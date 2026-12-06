//! Real-time audio visualiser: captures what the PC is playing (WASAPI loopback on the default
//! output device), runs an FFT and emits ~60 log-spaced bands per frame as `audio-spectrum`.
//! Works with Spotify desktop or anything else playing — no Spotify audio API needed.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use rustfft::{num_complex::Complex, FftPlanner};
use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

pub const BANDS: usize = 64;
const FFT: usize = 2048;

static RUNNING: AtomicBool = AtomicBool::new(false);
static GENERATION: AtomicU64 = AtomicU64::new(0);

#[tauri::command]
pub fn viz_start(app: AppHandle) -> Result<(), String> {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let gen = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::Builder::new()
        .name("focus-visualizer".into())
        .spawn(move || {
            if let Err(e) = run(&app, gen) {
                let _ = app.emit("audio-spectrum-error", e);
            }
            if GENERATION.load(Ordering::SeqCst) == gen {
                RUNNING.store(false, Ordering::SeqCst);
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn viz_stop() {
    GENERATION.fetch_add(1, Ordering::SeqCst);
    RUNNING.store(false, Ordering::SeqCst);
}

fn run(app: &AppHandle, gen: u64) -> Result<(), String> {
    let host = cpal::default_host();
    let device = host.default_output_device().ok_or("no output device")?;
    let config = device.default_output_config().map_err(|e| e.to_string())?;
    let channels = config.channels() as usize;
    let rate = config.sample_rate().0 as f32;
    let buf: Arc<Mutex<VecDeque<f32>>> = Arc::new(Mutex::new(VecDeque::with_capacity(FFT * 2)));

    static FRESH: AtomicBool = AtomicBool::new(false);
    fn push(buf: &Mutex<VecDeque<f32>>, mono: impl Iterator<Item = f32>) {
        FRESH.store(true, Ordering::Relaxed);
        let mut b = buf.lock().unwrap();
        for s in mono {
            b.push_back(s);
        }
        while b.len() > FFT {
            b.pop_front();
        }
    }

    let err_fn = |_e: cpal::StreamError| {};
    let stream_cfg: cpal::StreamConfig = config.clone().into();
    // On WASAPI, an input stream on an *output* device is a loopback capture.
    let stream = match config.sample_format() {
        cpal::SampleFormat::F32 => {
            let b = buf.clone();
            device.build_input_stream(&stream_cfg, move |data: &[f32], _: &_| push(&b, data.chunks(channels).map(|c| c.iter().sum::<f32>() / channels as f32)), err_fn, None)
        }
        cpal::SampleFormat::I16 => {
            let b = buf.clone();
            device.build_input_stream(&stream_cfg, move |data: &[i16], _: &_| push(&b, data.chunks(channels).map(|c| c.iter().map(|s| *s as f32 / 32768.0).sum::<f32>() / channels as f32)), err_fn, None)
        }
        cpal::SampleFormat::I32 => {
            let b = buf.clone();
            device.build_input_stream(&stream_cfg, move |data: &[i32], _: &_| push(&b, data.chunks(channels).map(|c| c.iter().map(|s| *s as f32 / 2147483648.0).sum::<f32>() / channels as f32)), err_fn, None)
        }
        f => return Err(format!("unsupported sample format {f:?}")),
    }
    .map_err(|e| e.to_string())?;
    stream.play().map_err(|e| e.to_string())?;

    let fft = FftPlanner::<f32>::new().plan_fft_forward(FFT);
    let window: Vec<f32> = (0..FFT).map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (FFT as f32 - 1.0)).cos()).collect();
    // Log-spaced band edges, 30 Hz … 16 kHz.
    let edges: Vec<usize> = (0..=BANDS)
        .map(|i| {
            let f = 30.0 * (16_000.0f32 / 30.0).powf(i as f32 / BANDS as f32);
            ((f / rate * FFT as f32) as usize).clamp(1, FFT / 2 - 1)
        })
        .collect();
    let mut smooth = vec![0f32; BANDS];
    let mut peak = 0.02f32;
    let mut scratch = vec![Complex::new(0f32, 0f32); FFT];
    let mut last = vec![0f32; BANDS];
    let mut last_energy = 0f32;
    let mut stale = 0u32;

    while RUNNING.load(Ordering::SeqCst) && GENERATION.load(Ordering::SeqCst) == gen {
        std::thread::sleep(std::time::Duration::from_millis(16));
        // WASAPI loopback delivers nothing during silence — decay to zero instead of freezing.
        if FRESH.swap(false, Ordering::Relaxed) {
            stale = 0;
        } else {
            stale += 1;
        }
        let samples: Vec<f32> = buf.lock().unwrap().iter().copied().collect();
        let mut bands = last.clone();
        let mut energy = last_energy;
        if stale > 8 {
            bands = vec![0f32; BANDS];
            energy = 0.0;
        } else if stale == 0 && samples.len() == FFT {
            for (i, s) in samples.iter().enumerate() {
                scratch[i] = Complex::new(s * window[i], 0.0);
            }
            fft.process(&mut scratch);
            for b in 0..BANDS {
                let (lo, hi) = (edges[b], edges[b + 1].max(edges[b] + 1));
                let mut m = 0f32;
                for bin in lo..hi {
                    m = m.max(scratch[bin].norm());
                }
                // tilt: boost highs a little so the spectrum looks even
                bands[b] = m * (1.0 + b as f32 / BANDS as f32 * 2.5);
            }
            let frame_peak = bands.iter().cloned().fold(0f32, f32::max);
            peak = (peak * 0.995).max(frame_peak).max(0.02);
            for b in bands.iter_mut() {
                *b = (*b / peak).sqrt().min(1.0);
            }
            energy = samples.iter().map(|s| s * s).sum::<f32>() / FFT as f32;
        }
        last = bands.clone();
        last_energy = energy;
        for i in 0..BANDS {
            let target = bands[i];
            smooth[i] = if target > smooth[i] { smooth[i] + (target - smooth[i]) * 0.6 } else { smooth[i] * 0.86 };
        }
        let _ = app.emit("audio-spectrum", (&smooth, energy.sqrt().min(1.0)));
    }
    drop(stream);
    Ok(())
}

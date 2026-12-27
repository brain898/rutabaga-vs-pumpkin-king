"""Offline mix from the project's Sound WAV reels. Run from the game root."""
from pathlib import Path
import subprocess
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly

RAW = Path("../../03-素材/1227-声音")
RATE = 48000
cache = {}


def take(reel, start, end):
    if reel not in cache:
        source, sr = sf.read(next(RAW.glob(f"music-{reel}s-*.wav")))
        assert sr == RATE
        cache[reel] = source
    return cache[reel][round(start * RATE):round(end * RATE)].copy()


# Timecodes are hand picked, independent of the generated section boundaries.
# Reduce the delay to the first transient, keep the release of each sound.
cuts = {
    19.2: dict(draw=(.175,.51), swing_sword_b=(1.805,2.07), gust=(3.29,4.16),
               shot_bow=(4.825,5.17), hit_bow=(6.435,6.75), parry=(8.045,8.4),
               wood=(9.655,10.0), pulp=(11.03,11.71), hit_heavy=(12.865,13.4),
               slam_hammer=(14.395,15.04), fall=(16.055,16.69), catch=(18.015,18.46)),
    18: dict(swing_sword=(.415,.70), swing_heavy=(1.695,2.31), player_roll=(3.19,3.77),
             edge=(4.63,5.02), flick=(7.855,8.11), snap=(13.525,13.9)),
    24: dict(paper=(4.85,5.44), break_wood=(7.25,7.99), bones_collapse=(9.62,10.49),
             boss_roar=(12.05,14.25), growl=(14.39,15.02), hiss=(16.91,17.4),
             boom=(19.18,20.61), bell=(21.61,23.96)),
    21.6: dict(tick=(.646,.84), seeds=(1.888,2.53), pickup_pumpkin=(3.615,3.99),
               coins=(5.50,6.2), glass=(9.055,9.5), chimes=(10.91,12.24),
               fire=(12.79,13.41), witch_cast=(13.86,15.55), gasp=(18.085,18.53),
               weight=(19.98,20.48)),
    14: dict(clear_fanfare=(.045,2.6), defeat=(3.53,6.5), victory=(8.23,13.98))
}
sounds = {k: take(reel,*span).mean(axis=1) for reel, row in cuts.items() for k, span in row.items()}
for i, at in enumerate([0,.555,1.17,1.77,2.38,2.98,3.56,4.18]):
    key = f"step_dirt_{i}" if i < 5 else f"step_stone_{i-5}"
    sounds[key] = take(24, at, at+.31).mean(axis=1)


def balance(x):
    x = sosfilt(butter(2, 47, 'highpass', fs=RATE, output='sos'), x)
    window = np.cumsum(np.r_[0., x*x])
    size = min(2400, len(x))
    rms = np.sqrt(max(window[size:]-window[:-size])/size)
    x *= min(.19/rms, .84/max(abs(x)))
    x[:96] *= np.linspace(0,1,96)
    tail = min(len(x)//4, 3800)
    x[-tail:] *= np.linspace(1,0,tail)
    return x


sounds = {k: balance(v) for k,v in sounds.items()}


def mix(key, *layers):
    parts = [np.pad(resample_poly(sounds[k],100,speed)*gain,(round(ms*48),0))
             for k, gain, speed, ms in layers]
    n = max(map(len, parts))
    sounds[key] = balance(sum(np.pad(p,(0,n-len(p))) for p in parts))


mix('hit_sword', ('snap',1,115,0),('hit_heavy',.74,129,3),('pulp',.4,155,12))
mix('hit_sword_b', ('hit_heavy',.9,117,0),('break_wood',.44,176,5),('edge',.26,123,0))
mix('kill_pumpkin', ('snap',.78,79,0),('pulp',.85,99,19),('fall',.55,90,0))
mix('hurt_player', ('weight',1,102,0),('gasp',.62,117,15))
mix('cast_staff', ('fire',1,145,0),('chimes',.37,153,39))
mix('shot_bow', ('flick',.9,103,0),('shot_bow',.55,74,24),('hiss',.18,144,29))
mix('player_roll', ('player_roll',1,157,0),('paper',.3,180,20),('step_dirt_0',.68,124,167))
mix('door', ('wood',.72,65,0),('break_wood',.4,73,30),('catch',.88,55,270))
mix('perfect', ('edge',.75,87,0),('chimes',.42,115,55),('gust',.7,138,0))
for key, data in sounds.items():
    if key in ['pulp','snap','gasp','flick']: continue
    name = key if key.startswith('step_') else 'sfx_'+key
    sf.write(f'assets-src/audio/{name}.wav', resample_poly(data,2,3),32000,subtype='PCM_16')


def export(path, reel, start, end, loudness, mono=False):
    x = take(reel,start,end)
    if mono:
        x = x.mean(axis=1)
        x[:500] *= np.linspace(0,1,500)
        x[-1800:] *= np.linspace(1,0,1800)
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar','48000','-ac',
                    '1' if mono else '2','-i','pipe:0','-af',
                    f'highpass=f=43,loudnorm=I={loudness}:TP=-2:LRA=10',
                    '-ar','44100','-b:a','96k' if mono else '160k',f'public/{path}.mp3'],
                   input=x.astype('<f4').tobytes(),check=True)


# Preserve both original game scores when refreshing the SFX, ambience and voice.
for i, name in enumerate(['field','fireplace','vault']):
    export('music/'+name,36,12*i+.45,12*i+11.55,-24,True)
for i, span in enumerate([(30,.065,6.92),(32,7.04,16.6),(32,17.30,22.3),
                          (32,23.02,28.8),(32,29.33,31.88)]):
    export(f'voice/intro_{i+1}',*span,-17,True)

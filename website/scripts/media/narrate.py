"""Create original local chapter audio + timing metadata. See ASSETS.md."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
import wave
import imageio_ffmpeg
from piper import PiperVoice
from piper.config import SynthesisConfig
root=Path(__file__).resolve().parents[2]
args=argparse.ArgumentParser()
args.add_argument("model",help="Path to the pinned Piper voice .onnx and adjacent .onnx.json")
opt=args.parse_args()
voice=PiperVoice.load(opt.model)
output=root/"public/media/voice"
output.mkdir(exist_ok=True,parents=True)
rows=[]
for chapter in json.loads((root/"src/cinema/script.json").read_text(encoding="utf8")):
    offsets=[0.0]
    with tempfile.TemporaryDirectory() as temp:
        wav=Path(temp)/"chapter.wav"
        with wave.open(str(wav),"wb") as dest:
            rate=voice.config.sample_rate
            dest.setparams((1,2,rate,0,"NONE","not compressed"))
            for cue in chapter["cues"]:
                spoken=cue.replace("MORPH","Morph").replace("datapath","data path")
                for chunk in voice.synthesize(spoken,syn_config=SynthesisConfig(length_scale=1.01)):
                    dest.writeframes(chunk.audio_int16_bytes)
                dest.writeframes(b"\0\0"*int(rate*.28))
                offsets.append(round(dest.tell()/rate,4))
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),"-loglevel","error","-y","-i",str(wav),"-codec:a","libmp3lame","-b:a","72k","-write_xing","1",str(output/(chapter["slug"]+".mp3"))],check=True)
    rows.append(offsets)
    print(chapter["slug"],offsets,flush=True)
(root/"src/cinema/timings.json").write_text(json.dumps(rows,indent=2)+"\n",encoding="utf8")

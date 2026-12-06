#!/usr/bin/env bash
# Builds the full video: intro + concepts video + concepts-with-code video + outro.
# The two middle videos must be rendered first (see their READMEs). Music is synthesized locally with ffmpeg.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p renders work

# 1. Intro and outro (HyperFrames, silent)
[ -f work/intro.mp4 ] || (cd intro && npx hyperframes render --quality high --output ../work/intro.mp4)
[ -f work/outro.mp4 ] || (cd outro && npx hyperframes render --quality high --output ../work/outro.mp4)

# 2. Music: a plucked Cmaj7 arpeggio over a soft pad (intro), resolving down to C (outro)
pluck() { echo "0.22*sin(2*PI*$2*(t-$1))*exp(-4*(t-$1))*gte(t,$1)"; }
INTRO="0.09*(sin(2*PI*130.81*t)+sin(2*PI*196*t)+0.6*sin(2*PI*329.63*t))*min(1,t/1.2)*min(1,(5-t)/1.0)"
for n in "0.15 523.25" "0.45 659.25" "0.75 783.99" "1.05 987.77" "1.45 1046.5"; do INTRO="$INTRO+$(pluck $n)"; done
OUTRO="0.09*(sin(2*PI*130.81*t)+sin(2*PI*196*t)+0.6*sin(2*PI*329.63*t))*min(1,t/1.5)*min(1,(6-t)/1.6)"
for n in "0.2 1046.5" "0.5 783.99" "0.8 659.25" "1.1 523.25" "1.9 261.63"; do OUTRO="$OUTRO+$(pluck $n)"; done
ffmpeg -v error -y -f lavfi -i "aevalsrc=exprs='$INTRO':s=48000:d=5" -af "aecho=0.8:0.6:180|360:0.3|0.15,loudnorm=I=-18:TP=-3,aresample=48000,atrim=0:5,afade=t=out:st=4.2:d=0.8,aformat=channel_layouts=stereo" work/intro-music.wav
ffmpeg -v error -y -f lavfi -i "aevalsrc=exprs='$OUTRO':s=48000:d=6" -af "aecho=0.8:0.6:180|360:0.3|0.15,loudnorm=I=-18:TP=-3,aresample=48000,atrim=0:6,afade=t=out:st=4.8:d=1.2,aformat=channel_layouts=stereo" work/outro-music.wav

# 3. Join: intro + video 1 + video 2 + outro, one encode. Each audio is cut to its picture so the cuts stay in sync.
V1=../pinux-concepts-explained/renders/pinux-conceptos.mp4
V2=../pinux-ports-plugs-in-code/renders/pinux-ports-plugs-en-codigo.mp4
vdur() { ffprobe -v error -select_streams v:0 -show_entries stream=duration -of csv=p=0 "$1"; }
D1=$(vdur "$V1"); D2=$(vdur "$V2")
ffmpeg -v error -y \
  -i work/intro.mp4 -i work/intro-music.wav \
  -i "$V1" \
  -i "$V2" \
  -i work/outro.mp4 -i work/outro-music.wav \
  -filter_complex "\
[0:v]fps=30,format=yuv420p[v0];[1:a]aresample=48000,aformat=channel_layouts=stereo[a0];\
[2:v]fps=30,format=yuv420p[v1];[2:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:$D1,asetpts=N/SR/TB[a1];\
[3:v]fps=30,format=yuv420p[v2];[3:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:$D2,asetpts=N/SR/TB[a2];\
[4:v]fps=30,format=yuv420p[v3];[5:a]aresample=48000,aformat=channel_layouts=stereo[a3];\
[v0][a0][v1][a1][v2][a2][v3][a3]concat=n=4:v=1:a=1[v][a]" \
  -map "[v]" -map "[a]" -c:v libx264 -preset medium -crf 18 -c:a aac -b:a 192k -movflags +faststart \
  renders/pinux-conceptos-completo.mp4
ffprobe -v error -show_entries format=duration -of csv=p=0 renders/pinux-conceptos-completo.mp4

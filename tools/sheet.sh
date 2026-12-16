#!/bin/bash
# contact sheet of images: sheet.sh out.jpg cols cellw cellh img...
out="$1"; cols="$2"; w="$3"; h="$4"; shift 4
args=(); f=""; n=0
for i in "$@"; do
  args+=(-i "$i"); f+="[$n:v]scale=$w:$h:force_original_aspect_ratio=decrease,pad=$w:$h:(ow-iw)/2:(oh-ih)/2:black,setsar=1[v$n];"; n=$((n+1))
done
lay=""; ins=""
for ((k=0;k<n;k++)); do lay+="$(( (k%cols)*w ))_$(( (k/cols)*h ))"; [ $k -lt $((n-1)) ] && lay+="|"; ins+="[v$k]"; done
if [ $n -eq 1 ]; then ffmpeg -v error -y "${args[@]}" -filter_complex "${f%;}" -map "[v0]" -frames:v 1 -q:v 3 "$out"; else
ffmpeg -v error -y "${args[@]}" -filter_complex "${f}${ins}xstack=inputs=$n:layout=$lay:fill=black[o]" -map "[o]" -frames:v 1 -q:v 3 "$out"; fi

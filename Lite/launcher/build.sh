#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 generate.py
"${RESINATOR:-resinator}" /:no-preprocess map.rc map.obj
"${ZIG:-zig}" cc -target x86_64-windows-gnu -municode -Wl,--subsystem,windows -Os -s -Wall launcher.c map.obj -lws2_32 -lshell32 -luser32 -lbcrypt -o ../LunarMapLauncher.exe

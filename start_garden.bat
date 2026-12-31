@echo off
echo Starting Endless Flower Valley at http://localhost:8080 ...
start "" http://localhost:8080
python -m http.server 8080 --directory "C:\flower-garden"

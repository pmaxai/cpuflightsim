FROM nginx:alpine
COPY dist/flight-sim.html /usr/share/nginx/html/index.html

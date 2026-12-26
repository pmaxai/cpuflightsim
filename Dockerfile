FROM nginx:alpine
COPY dist/flight-sim.html /usr/share/nginx/html/index.html
COPY dist/render-test.html /usr/share/nginx/html/render-test.html

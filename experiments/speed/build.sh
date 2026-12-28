# usage: sh build.sh  -> paint.wasm (SIMD) and paint-scalar flags can be compared by editing -msimd128
clang --target=wasm32 -O3 -msimd128 -mbulk-memory -ffast-math -nostdlib -Wl,--no-entry -o paint.wasm paint.c

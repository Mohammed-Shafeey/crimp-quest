# The scanner's model

- `read-a.onnx`, `read-b.onnx`, `read-c.onnx`, `tap.onnx`: [MobileSAM](https://github.com/ChaoningZhang/MobileSAM) (Apache License 2.0, see `LICENSE-MobileSAM.txt`), converted to ONNX with half precision weights. The image encoder is cut in three: the first layers run in strips, and the other two parts are never loaded together. Its larger layers also run in pieces. All of this is to need far less memory on a phone. The answers are the same.
- `ort.mjs`, `ort.wasm`: [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1 (MIT License, see `LICENSE-onnxruntime.txt`).

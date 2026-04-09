"use client";

import { useState, useRef } from "react";
import type { ValidateResponse } from "@/lib/types";

interface BillScannerProps {
  onResult: (result: ValidateResponse) => void;
}

const MAX_IMAGES = 5;
const MAX_DIMENSION = 1024;
const JPEG_QUALITY = 0.55;

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      let { width, height } = img;

      // Cap both width and height
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        const scale = MAX_DIMENSION / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, width, height);
      const base64 = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
      resolve(base64);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image"));
    };
    img.src = url;
  });
}

export default function BillScanner({ onResult }: BillScannerProps) {
  const [images, setImages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files) return;

    const remaining = MAX_IMAGES - images.length;
    const toProcess = Array.from(files).slice(0, remaining);

    setProcessing(true);
    try {
      const compressed = await Promise.all(toProcess.map(compressImage));
      setImages((prev) => {
        const allowed = MAX_IMAGES - prev.length;
        return [...prev, ...compressed.slice(0, allowed)];
      });
    } catch {
      setError("Failed to process image");
    } finally {
      setProcessing(false);
    }

    e.target.value = "";
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleValidate() {
    if (images.length === 0) return;

    setLoading(true);
    setError("");

    const pin = sessionStorage.getItem("app_pin") ?? "";

    try {
      const res = await fetch("/api/validate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-app-pin": pin,
        },
        body: JSON.stringify({
          images: images.map((img) => img.replace(/^data:image\/\w+;base64,/, "")),
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Validation failed");
      }

      const result: ValidateResponse = await res.json();
      onResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="scanner-container">
      <h1>Scan Bill</h1>
      <p>Take photos of your restaurant bill</p>

      <div className="image-grid">
        {images.map((img, i) => (
          <div key={i} className="image-thumb">
            <img src={img} alt={`Bill section ${i + 1}`} />
            <button
              onClick={() => removeImage(i)}
              className="remove-btn"
              aria-label="Remove image"
            >
              &times;
            </button>
          </div>
        ))}
      </div>

      {processing && <p className="processing">Processing images...</p>}

      {images.length < MAX_IMAGES && !processing && (
        <div className="upload-actions">
          <button
            onClick={() => cameraInputRef.current?.click()}
            className="btn btn-secondary"
          >
            Camera
          </button>
          <button
            onClick={() => galleryInputRef.current?.click()}
            className="btn btn-secondary"
          >
            Gallery
          </button>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      )}

      <p className="image-count">
        {images.length} / {MAX_IMAGES} photos
      </p>

      {error && <p className="error">{error}</p>}

      <button
        onClick={handleValidate}
        disabled={images.length === 0 || loading}
        className="btn btn-primary"
      >
        {loading ? "Analyzing..." : "Validate Bill"}
      </button>
    </div>
  );
}

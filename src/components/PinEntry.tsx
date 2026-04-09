"use client";

import { useState } from "react";

interface PinEntryProps {
  onSuccess: () => void;
}

export default function PinEntry({ onSuccess }: PinEntryProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/validate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-app-pin": pin,
        },
        body: JSON.stringify({ images: [] }),
      });

      if (res.status === 401) {
        setError("Wrong PIN");
        setLoading(false);
        return;
      }

      // Status 400 (no_images) means PIN was correct
      if (res.status === 400 || res.ok) {
        sessionStorage.setItem("app_pin", pin);
        onSuccess();
        return;
      }

      setError("Something went wrong");
      setLoading(false);
    } catch {
      setError("Something went wrong");
      setLoading(false);
    }
  }

  return (
    <div className="pin-container">
      <h1>Bill Checker</h1>
      <p>Enter PIN to continue</p>
      <form onSubmit={handleSubmit}>
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="Enter PIN"
          autoFocus
          className="pin-input"
        />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={loading || !pin} className="btn btn-primary">
          {loading ? "Checking..." : "Enter"}
        </button>
      </form>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import PinEntry from "@/components/PinEntry";
import BillScanner from "@/components/BillScanner";
import ResultsView from "@/components/ResultsView";
import type { ValidateResponse } from "@/lib/types";

type AppState = "pin" | "scan" | "results";

export default function Home() {
  const [state, setState] = useState<AppState>("pin");
  const [result, setResult] = useState<ValidateResponse | null>(null);

  useEffect(() => {
    const savedPin = sessionStorage.getItem("app_pin");
    if (savedPin) {
      setState("scan");
    }
  }, []);

  function handlePinSuccess() {
    setState("scan");
  }

  function handleResult(data: ValidateResponse) {
    setResult(data);
    setState("results");
  }

  function handleReset() {
    setResult(null);
    setState("scan");
  }

  return (
    <main>
      {state === "pin" && <PinEntry onSuccess={handlePinSuccess} />}
      {state === "scan" && <BillScanner onResult={handleResult} />}
      {state === "results" && result && (
        <ResultsView result={result} onReset={handleReset} />
      )}
    </main>
  );
}

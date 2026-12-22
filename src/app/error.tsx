"use client";
import { useEffect } from "react";
import "@/site/leaf.css";

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <section className="lost">
      <h1 className="hand">That stroke went wrong</h1>
      <p className="lead">This page ran into an error. Your saved work is still in this browser. Try again, or reload the page.</p>
      <button className="btn btn-main" type="button" onClick={reset}>
        Try again
      </button>
    </section>
  );
}

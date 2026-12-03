# HybridCalc — Multi-Mode Hybrid Calculator App

A zero-dependency Progressive Web App (PWA) combining five calculator modes in a single responsive workspace:

1. **Standard & Scientific**: Live expression input + tactile keypad, `DEG`/`RAD` toggle, `2nd` inverse trig functions, factorials, roots, powers, percentages, memory registers (`MC`, `MR`, `M+`, `M-`, `MS`), and `ANS` recall.
2. **Graphing**: Interactive HTML5 Canvas plotter supporting dual simultaneous functions `f₁(x)` and `f₂(x)` with drag-to-pan, scroll-to-zoom, and live coordinate tracking.
3. **Programmer**: Live `HEX`, `DEC`, `OCT`, and `BIN` conversion across 8-bit, 16-bit, and 32-bit word sizes with bitwise operations (`AND`, `OR`, `XOR`, `NOT`, `<< 1`, `>> 1`).
4. **Unit Converter & Loan/EMI**: Instant conversions for Length, Weight/Mass, Temperature, Digital Storage, and Speed, plus an EMI loan calculator.
5. **History Tape & PWA**: Persistent calculation history (`localStorage`), Dark/Light theme toggle, keyboard shortcuts (`Enter`, `Escape`), and offline Service Worker caching.

## Run Locally

Start the built-in Python server from the project root:

```bash
python serve.py
```

Then open `http://127.0.0.1:8080/` in your browser (or `http://127.0.0.1:8080/tests/test-runner.html` to run the in-browser unit tests).

# Bench records

Results kept on purpose, as a record of what was measured when (routine runs
go to `../results/`, which is not committed).

- `2026-12-10-software-passes.json`: SwiftShader, 1280 × 720, medium; 100 and
  500 elements × effects 0/1 × glow 0/4 × haze 0/0.6; every GPU pass.
- `2026-12-10-software-capacity.json`: SwiftShader, medium; the `--capacity`
  search (most lit elements at 60 fps, and within the 1 ms main-thread budget).

Software GPU times only compare features with each other; see ADR 0003.

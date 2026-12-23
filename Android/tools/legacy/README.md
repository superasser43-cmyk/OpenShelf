# Legacy DEX generator (retired)

These files built the 1.1.2 APK by writing `classes.dex` byte by byte. That is
where the launch crash came from:

* `dex.py` writes every `code_item` with `outs_size = 6` (`H(code.reg, code.ins, 6, 0)`),
  but the two constructors have `registers_size = 1`. ART's dex verifier rejects the
  whole file: `Failure to verify dex file 'classes.dex': outs_size (6d) > registers_size (1d)`.
* `activity.py` also emits the `loadDataWithBaseURL` call as `0x0407, 0x0674, ...`,
  which encodes `invoke-virtual/range` with method index 1652 and first register 33
  in a dex that has 52 methods and 14 registers.

Kept for reference only. `../build.py` now compiles `../src` with javac, dexes it with
d8, packages it with aapt2 and signs it with apksigner.

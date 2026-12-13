# Rider rig (models/rider.glb) - inspection + runtime repair (W11)

## Skeleton
20 bones, one per name in `RIDER.bones`: Root > Hips > Spine > Chest > (Neck > Head, Shoulder.L/R > Elbow > Wrist),
Hips > Hip.L/R > Knee > Ankle > Foot. Rest rotations are identity (translation-only rest pose, T-pose),
model space: +Y up, +Z forward, +X = character-left (`.L`). Height 1.78 u. 20 SkinnedMeshes, 166 683 vertices.

## Defects found (measured at load by `js/anim/rider-rig.js`, report in `ANIM.rig.report`)
1. **skinning=false** on all 20 SkinnedMesh materials (r128 needs `material.skinning=true`): shader ignored the bones,
   the rider stayed in T-pose and every bone rotation was invisible. Fixed (`skinningFixed: 20`); materials shared with
   static meshes are cloned first, `needsUpdate=true`.
2. **20 private Skeleton copies** (one per mesh) -> replaced by one shared Skeleton (20x fewer bone matrix updates).
3. **Joint pivots off the limbs**: knee 5.5 cm, elbow 10 cm away from the mesh centre line (hand/arm hung behind the
   bone) -> pivots re-centred on measured limb centre lines (`kneeLOffset 0.056`, `elbowLOffset 0.102`).
4. **Weights = "nearest joint head"**: the thigh/shin seam lay 19.5 cm above the knee (the knee bone drove the lower
   half of the thigh; elbow half of the upper arm; Neck drove the jaw). Re-weighted along each chain with smooth
   blend zones: seam error 0.195 -> 0.007 m. Every step is guarded by a measurement, so a corrected rider.glb
   (W10 re-export, same bone names) is left untouched.

## Bone axes / limb data
Hinge joints (knee/elbow) are solved by `ANIM.solve2` (two-bone IK, hinge-correct): the upper bone frame is built from
(limb direction, pole direction), so knees only flex forward and elbows back/out, never twist. Segment lengths are
in `ANIM.rig.len` (thigh, shin, upper, fore). Hand frame: fingers = wrist -> fingertip, palm normal toward the thigh.

## Scooter parts
No parts in the GLB (until W3's `userData.parts/anchors`): `scooter-anim.js` derives body / steer / front+rear wheel
pivots from bounding boxes (splitting the tyre mesh in two), grips from the bar width and the deck profile by ray casts;
the W3 contract is used when present.

## Measurements (QA: `ANIM.measure()`, world space)
handL/handR (wrist vs the grip-derived palm target) and footL/footR (ankle vs the planted sole target) are 0.000 m
while riding at rest, cruising and turning (scenario `w11-anim.json` asserts < 3 cm).

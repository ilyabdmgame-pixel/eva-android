"""Project the two climbing arms into the 402 × 540 sprite canvas.

The painted palms are the end effectors. Use the same outward elbow branch
for both sleeves, and mirror the finished pose when facing the other way.
"""
import numpy as np


def vec(x, y):
    return np.array([x, y], dtype=float)


def elbow_pose(far, shoulder, palm, lift):
    delta = palm - shoulder
    reach = np.linalg.norm(delta)
    if reach <= 0:
        raise ValueError("A grip needs a direction")
    axis = delta / reach
    normal = vec(-axis[1], axis[0])
    # The far elbow stays below the lifting sleeve. The near elbow
    # straightens before the supporting hand takes the body's weight.
    if far:
        upper = np.interp(reach, [92, 116, 130, 164], [59, 52, 50, 70])
        lower = np.interp(reach, [96, 116, 130, 164], [62, 63, 68, 87])
        hand = 17
    else:
        upper = np.interp(reach, [116, 131, 146, 175], [54, 55, 60, 72])
        lower = np.interp(reach, [116, 131, 146, 175], [65, 66, 72, 87])
        hand = 19
    upper += lift
    forearm = lower + hand
    along = (upper**2 + reach**2 - forearm**2) / (2 * reach)
    bend = np.sqrt(max(0, upper**2 - along**2))
    elbow = shoulder + axis * along + normal * bend
    wrist = palm + (elbow - palm) * (hand / forearm)
    return elbow, wrist

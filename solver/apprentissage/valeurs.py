"""Apprend le réseau qui prédit la valeur d'un flop à deux, sur les exemples de `valeurs exemples`.

    pip install jax optax
    python3 apprentissage/valeurs.py            depuis solver/ ; écrit data/valeurs.bin

Une table sur vingt ne sert pas à apprendre : elle mesure l'erreur.
"""

import glob
import sys
import time

import jax
import jax.numpy as jnp
import numpy as np
import optax

FACTS, TYPES = 15, 169
WIDTH = FACTS + TYPES * 2 + TYPES * 8
HIDDEN = [384, 256, 256]


def option(name, usual):
    return type(usual)(sys.argv[sys.argv.index(name) + 1]) if name in sys.argv else usual


def load():
    rows, table = [], []
    for path in sorted(glob.glob("target/exemples/*.bin")):
        x = np.fromfile(path, "<f4")
        x = x[: len(x) // WIDTH * WIDTH].reshape(-1, WIDTH)
        rows.append(x)
        table += [int(path.split("/")[-1][:-4])] * len(x)
    x = np.concatenate(rows)
    y = x[:, FACTS + 2 * TYPES :].reshape(-1, 2, 2, 2 * TYPES)
    return x[:, :FACTS], x[:, FACTS : FACTS + 2 * TYPES], y, np.array(table)


def start(key, sizes):
    out = []
    for i, (a, b) in enumerate(zip(sizes, sizes[1:])):
        key, k = jax.random.split(key)
        size = 1e-3 if i == len(sizes) - 2 else a**-0.5
        out.append((jax.random.normal(k, (a, b)) * size, jnp.zeros(b)))
    return out


def predict(net, x):
    for w, b in net[:-1]:
        x = jax.nn.silu(x @ w + b)
    w, b = net[-1]
    return x @ w + b


def learn(x, total, weight, importance, good, hidden, passes, decay, seed=1):
    """Moindres carrés pondérés : chaque main compte selon son poids à la mesure et son importance."""
    size = 256
    good = good.copy()
    steps = passes * (len(good) // size)
    rate = optax.warmup_cosine_decay_schedule(1e-5, 1.5e-3, min(500, steps // 10), steps, 1e-6)
    adam = optax.adamw(rate, weight_decay=decay)
    net = start(jax.random.PRNGKey(seed), [x.shape[1]] + hidden + [2 * TYPES])
    state = adam.init(net)
    target = total / np.maximum(weight, 1e-9)

    def loss(net, x, y, w):
        return jnp.sum(w * (predict(net, x) - y) ** 2) / jnp.sum(w)

    @jax.jit
    def step(net, state, x, y, w):
        value, grad = jax.value_and_grad(loss)(net, x, y, w)
        move, state = adam.update(grad, state, net)
        return optax.apply_updates(net, move), state, value

    rng = np.random.default_rng(seed)
    began = time.time()
    for k in range(passes):
        rng.shuffle(good)
        sum_ = 0.0
        for i in range(0, len(good) - size + 1, size):
            j = good[i : i + size]
            net, state, v = step(net, state, x[j], target[j], weight[j] * importance[j])
            sum_ += float(v)
        if k % 10 == 9 or k == passes - 1:
            print(f"  passe {k + 1} : {sum_ / (len(good) // size):.5f}, {time.time() - began:.0f} s", flush=True)
    return net


def apply(net, x):
    return np.concatenate([np.array(predict(net, x[i : i + 4096])) for i in range(0, len(x), 4096)])


def report(name, y, guess, importance, keep):
    w = y[keep, 1] * importance[keep]
    t = y[keep, 0] / np.maximum(y[keep, 1], 1e-9)
    zero, left = [(w * (t - g) ** 2).sum() / w.sum() for g in (0.0, guess[keep])]
    print(f"{name} : dispersion {zero**.5:.4f}, reste {left**.5:.4f}, écart retiré {zero - left:.6f}", flush=True)


if __name__ == "__main__":
    facts, ranges, y, table = load()
    test = table % 20 == 0
    print(f"{len(facts)} lignes, {len(set(table))} tables, {test.sum()} lignes de contrôle")
    combos = np.array([6 if t // 13 == t % 13 else 4 if t // 13 < t % 13 else 12 for t in range(TYPES)] * 2)
    # Importance d'une main : sa part de la range, avec un plancher pour celles qu'on n'y joue pas.
    importance = (0.3 * combos / 7.85 + 0.7 * ranges).astype(np.float32)
    quick, fine = y[:, 0], y[:, 1]
    seen = fine[:, 1].sum(1) > 0
    out, all_ = [], []
    # Deux réseaux, chacun sur une moitié des tables : leur écart dit ce que valent les exemples.
    for half in range(2):
        good = np.where(~test & (table % 2 == half))[0]
        mean, spread = facts[good].mean(0), facts[good].std(0) + 1e-3
        # Une range très étroite a quelques types énormes : la racine garde les autres visibles.
        inputs = np.concatenate([(facts - mean) / spread, np.sqrt(ranges) / 2], 1).astype(np.float32)
        passes, slow = option("--passes", 60), option("--frein", 1.0)
        net = learn(inputs, quick[:, 0], quick[:, 1], importance, good, HIDDEN, passes, slow, half)
        # Ce que le calcul fin ajoute au rapide : une correction plus simple, apprise sur moins de lignes.
        small = learn(inputs, fine[:, 0], fine[:, 1], importance, good[seen[good]], [48], passes, slow, half)
        all_.append([apply(net, inputs), apply(small, inputs)])
        out += [mean, spread]
        for layers in (net, small):
            out.append([len(layers), layers[0][0].shape[0]] + [len(b) for _, b in layers])
            for w, b in layers:
                out += [np.array(w).ravel(), np.array(b)]
    for name, guess in [("réseau 1", all_[0]), ("réseau 2", all_[1]), ("moyenne", np.mean(all_, 0))]:
        report(f"{name}, rapide", quick, guess[0], importance, test)
        report(f"{name}, correction", fine, guess[1], importance, test & seen)
    np.concatenate([np.asarray(x, "<f4").ravel() for x in out]).tofile(option("--sortie", "data/valeurs.bin"))

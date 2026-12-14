export const maps = [
  {
    name: "Белый перевал",
    env: "Альпы",
    size: 160,
    points: [
      [-45, 42],
      [0, 0],
      [45, -42],
    ],
    cover: "alps",
  },
  {
    name: "Станция 09",
    env: "Метро",
    size: 28,
    points: [
      [-13, 7],
      [0, 0],
      [13, -7],
    ],
    cover: "metro",
  },
  {
    name: "Ист-Ривер",
    env: "Манхэттен",
    size: 120,
    points: [
      [-53, 32],
      [0, 0],
      [53, -32],
    ],
    cover: "city",
  },
];
export function layout(id) {
  const list = [];
  const put = (kind, x, z, w, h, d) => list.push({ kind, x, z, w, h, d });
  const pair = (kind, x, z, w, h, d) => {
    put(kind, x, z, w, h, d);
    put(kind, -x, -z, w, h, d);
  };
  if (id === 0) {
    pair("hangar", -24, 30, 17, 7, 10);
    pair("hangar", 32, 9, 10, 6, 16);
    pair("rock", -40, 18, 9, 5, 12);
    pair("rock", 14, 37, 8, 4, 8);
    pair("rock", -7, 16, 6, 3, 6);
    pair("rock", -32, 40, 9, 3, 5);
    pair("cargo", 6, 22, 10, 3.2, 3.8);
    pair("cargo", -23, 2, 4, 3.2, 10);
    pair("cargo", 38, 33, 12, 3, 4);
    pair("cargo", 17, 12, 4, 3, 10);
    pair("fence", 3, 6, 6, 1.1, 1);
    pair("fence", -19, 19, 7, 1.2, 1);
    pair("box", -7, 31, 4, 2.4, 4);
    pair("box", -7, 5, 2.4, 2.2, 3);
    pair("box", -14, 10, 2, 2, 2);
    pair("box", 24, 28, 4, 2, 3);
    pair("box", -11, 39, 4, 2.2, 3);
    pair("fence", 4, 39, 8, 1.2, 1);
  } else if (id === 1) {
    pair("train", -18, 10, 3.6, 3.7, 18);
    pair("train", -18, -16, 3.6, 3.7, 18);
    pair("kiosk", 8, 12, 5, 4, 9);
    pair("kiosk", -8, 20, 6, 4, 4);
    pair("kiosk", 10, -1, 4, 4, 5);
    pair("bench", 0, 12, 6, 1.2, 1);
    pair("bench", -11, 2, 4, 1.25, 1);
    pair("box", -4, 5, 2, 1.9, 2);
    for (let z of [-20, -10, 0, 10, 20]) {
      pair("pillar", 4, z, 1.6, 7, 1.6);
      pair("pillar", 23, z, 2, 7, 2);
    }
    pair("box", 12, 20, 3, 2, 2);
  } else {
    pair("tower", -32, 31, 20, 35, 16);
    pair("tower", 31, 13, 16, 23, 17);
    pair("tower", -37, 0, 12, 45, 13);
    pair("tower", 14, 31, 12, 16, 13);
    pair("bus", -12, 16, 3.6, 3.4, 12);
    pair("bus", 22, 0, 11, 3.5, 3.5);
    pair("cargo", 37, 32, 12, 3.2, 4);
    pair("cargo", -17, 33, 4, 3, 10);
    pair("fence", -20, 7, 7, 1.15, 1);
    pair("fence", 3, 7, 7, 1.2, 1);
    pair("fence", -4, 37, 8, 1.2, 1);
    pair("box", 6, 17, 4, 2.3, 4);
    pair("box", -7, 5, 3, 2.3, 3);
    pair("box", -6, 29, 4, 2.4, 4);
    pair("box", -28, 15, 3, 2, 4);
    pair("fence", 24, 38, 7, 1.2, 1);
  }
  if (id !== 1) {
    pair("wreck", 8, 69, 2.4, 1.66, 5);
    pair("wreck", -14, 51, 5, 1.66, 2.4);
    pair("ruin", -33, 61, 13, 9, 10);
    pair("ruin", 39, 57, 14, 13, 13);
    pair("fence", -4, 61, 6, 1.15, 1);
    pair("box", 4, 54, 2.6, 2.25, 2.6);
    pair("fence", -7, 97, 5, 1.15, 1);
    pair("cargo", 17, 92, 11, 3, 4);
    pair("box", -20, 91, 3, 3, 4);
    pair("box", -9, 73, 3, 2, 3);
    pair("wreck", -54, 18, 2.4, 1.6, 5);
    pair("wreck", 48, 45, 5, 1.6, 2.4);
    for (let s of [-1, 1]) {
      pair("ruin", s * 68, 5, 12, 9, 14);
      pair("cargo", s * 57, 59, 5, 3.2, 12);
      pair("wreck", s * 66, 83, 2.5, 1.6, 5);
      pair("fence", s * 38, 44, 1, 1.15, 5);
      if (id === 2) {
        for (let i = 0; i < 5; i++) {
          pair("tower", s * 92, i * 23 + 4, 18, 14 + ((i * 19) % 41), 15);
          if (i !== 1 && i !== 2)
            pair("tower", s * 45, i * 20 + 10 + 40, 19, 24 + i * 9, 13);
        }
        pair("tower", s * 26, 101, 15, 37, 17);
        pair("bus", s * 23, 73, 12, 3, 3);
      } else {
        for (let i = 0; i < 6; i++)
          pair(
            "rock",
            s * (77 + i * 10),
            i * 18 + 17,
            7 + i,
            4 + i * 0.62,
            8 + i,
          );
        pair("hangar", s * 46, 112, 21, 8, 13);
        pair("hangar", s * 83, 68, 17, 7, 9);
        pair("ruin", s * 119, 39, 14, 12, 11);
        pair("cargo", s * 29, 130, 4, 3.2, 13);
        pair("box", s * 8, 119, 4, 2.5, 3);
      }
    }
    if (!id)
      for (let i = 0; i < 140; i++) {
        let x = 25 + ((i * 71) % 129),
          z = ((i * 43) % 308) - 154;
        if (
          list.every(
            (b) =>
              Math.abs(x - b.x) > b.w / 2 + 2 ||
              Math.abs(z - b.z) > b.d / 2 + 2,
          ) &&
          Math.hypot(x - 45, z + 42) > 7
        )
          pair("pine", x, z, 0.65, 6 + (i % 6), 0.65);
      }
  }
  for (let b of list)
    b.health =
      {
        box: 65,
        fence: 130,
        cargo: 240,
        bench: 50,
        kiosk: 165,
        ruin: 340,
        wreck: 115,
        pine: 62,
      }[b.kind] || 0;
  return list;
}

// The same little shell and face anchor every pose, including the ones with props.
const ink = '#061a2e';
const navy = '#102f4e';
const blue = 'var(--bug-shell, var(--bug-sky))';
const ice = '#d5f3ff';

function svg(tag, attributes, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

const group = (name, ...parts) => svg('g', { class: name }, ...parts);
const path = (d, fill, stroke = 'none', width = 3) => svg('path', { d, fill, stroke, 'stroke-width': width });
const line = (d, stroke = ink, width) => path(d, 'none', stroke, width);
const dot = (cx, cy, r, fill, stroke = 'none') => svg('circle', { cx, cy, r, fill, stroke });

function legs(pose) {
  if (pose === 'exhausted') return group('bug-legs',
    group('bug-stride', line('M34 65 23 73 13 73M51 65 56 74 64 74M75 64 88 71 97 71', '#5296bc', 5)),
    group('bug-stride', line('M26 64 13 72 4 72M46 66 40 77 30 77M63 65 71 77 83 77', ice, 5)));
  return group('bug-legs',
    group('bug-stride', line('M34 63 25 73 22 82M51 63 55 74 55 84M75 61 88 69 94 79', '#5296bc', 5)),
    group('bug-stride', line('M26 61 12 70 7 81M46 63 37 74 36 85M63 63 73 72 77 83', ice, 5)));
}

function shell() {
  return group('bug-shell',
    path('M4 57C4 36 22 21 42 21Q60 21 68 36L64 63Q44 76 12 68Q4 66 4 57Z', blue, ink, 4),
    path('M7 56Q24 65 51 55L59 63Q40 73 12 66Q6 64 7 56Z', '#0a467d44'),
    group('bug-prompt', line('M19 41l7 7-7 7m13 0h7', navy, 5)));
}

function eyes(pose) {
  switch (pose) {
    case 'sleep':
      return line('M60 52q4 5 9 0m11 0q5 5 9 0', ice, 4);
    case 'shower':
    case 'eat':
      return line('M60 52q4-8 9 0m11 0q5-8 9 0', ice, 4);
    case 'chill':
      return group('bug-shades',
        path('M48 43h51l-4 14H81l-6-9-5 9H54Z', ink, blue),
        line('M57 51l4-4m23 4 4-4', ice));
    case 'panic':
      return group('bug-eyes', dot(64, 48, 5, ice), dot(85, 48, 5, ice), dot(75, 59, 3, blue));
    case 'exhausted':
      return group('bug-tired-eyes',
        line('M59 46l11 3m9-3 11 3M61 51h6m14 0h6', ice, 4),
        path('M72 59Q78 54 85 60L84 67Q78 73 72 66Z', ink, ice, 2),
        group('bug-tongue', path('M76 63h6v7q-3 6-6 0Z', '#ef9b9f', ink, 2), line('M79 65v5', '#a85569', 1.5)));
    default:
      return group('bug-eyes', line(pose === 'look' ? 'M65 47v7' : 'M65 47v7m19-7v7', ice, 6));
  }
}

function antennae(pose) {
  if (pose === 'exhausted') return group('bug-antennae',
    line('M60 36Q49 15 42 39M78 32Q97 16 101 40', ice, 4),
    dot(42, 39, 5, blue, ink), dot(101, 40, 5, blue, ink));
  return group('bug-antennae',
    line('M60 36Q59 19 47 12M78 32Q80 17 90 12', ice, 4),
    dot(47, 12, 5, blue, ink), dot(90, 12, 5, blue, ink));
}

function accessory(pose) {
  switch (pose) {
    case 'look':
      return group('bug-telescope',
        path('M80 45H95V41H109V37H124V63H109V59H95V55H80Z', navy, ice, 4),
        line('M96 42v16m13-19v22', blue, 4),
        path('M125 37c8 0 8 26 0 26s-8-26 0-26Z', blue, ink));
    case 'sleep':
      return group('bug-cap',
        path('M48 40Q41 21 28 24Q49 1 84 26Z', blue, ink),
        line('M49 37Q64 25 86 31', ice, 8), dot(27, 24, 6, ice, ink),
        group('bug-dream', line('M64 8h8l-8 8h8M82 0h12L82 13h12', ice, 4)));
    case 'shower':
      return group('bug-suds',
        path('M46 39Q33 28 51 24Q55 11 67 19Q82 9 84 23Q100 23 92 37Q67 32 46 39Z', ice, navy),
        group('bug-bubbles', dot(32, 24, 5, blue, ice), dot(6, 43, 6, blue, ice)));
    case 'chill':
      return group('bug-music', line('M6 22V9l16-4v12', ice, 4), dot(4, 22, 5, ice), dot(19, 17, 5, ice));
    case 'eat':
      return group('bug-snack',
        path('M94 55a16 16 0 1 1-13 19q10 3 9-6 10-1 4-13Z', '#f3c781', ink, 4),
        dot(103, 64, 3, navy), dot(105, 78, 3, navy), dot(94, 80, 2, navy));
    case 'drink':
      return group('bug-sip',
        path('M87 69h26l-5 23H92Z', blue, ink, 4),
        line('M77 61l14-4 9 14M85 69h30', ice, 4));
    case 'panic':
      return group('bug-alarm', line('M9 10l8 10M24 4l3 10', ice, 5));
    case 'exhausted':
      return group('bug-out-of-breath',
        group('bug-sweat', path('M104 21Q94 35 98 39Q103 44 108 38Q111 34 104 21Z', ice, navy, 2)),
        group('bug-huff', line('M101 59h9q9 0 6-5q-2-4-6-1M101 67h15q9 0 8 6q-1 5-7 2', ice, 3)));
  }
}

export function bugSprite(activity = 'walk', { toxic = false } = {}) {
  const visor = 'M47 51C47 21 96 20 96 49Q96 70 71 70Q47 70 47 51Z';
  const face = group('bug-face',
    path(visor, navy, ink, 7), line(visor, blue, 4),
    eyes(activity));
  if (!['sleep', 'shower'].includes(activity)) face.prepend(antennae(activity));
  if (toxic) face.append(group('bug-toxic-brows',
    line('M57 39l13 5m9 0 12-5', '#c4a4ef', 4)));
  const prop = accessory(activity);
  if (prop) face.append(prop);
  const sprite = svg('svg', {
    class: 'bug-sprite', viewBox: '0 0 100 100', 'data-pose': activity, 'aria-hidden': 'true', focusable: 'false',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-width': 3,
  }, legs(activity), group('bug-body', shell(), face));
  if (toxic) {
    sprite.setAttribute('data-toxic', 'true');
    sprite.prepend(group('bug-toxic-haze',
      group('bug-toxic-wisp', line('M13 33q-8-7-2-15q4-6-1-12', '#c4a4ef', 3)),
      group('bug-toxic-wisp', line('M31 25q8-7 1-13q-4-4 0-9', 'var(--bug-toxic)', 3))));
  }
  if (activity === 'shower') sprite.prepend(group('bug-shower',
    line('M7 43V7Q7-3 19-3H35', blue, 5),
    path('M19 5Q35-18 51 5Z', ice, ink),
    group('bug-rain', line('M22 10l-3 6m14-6v8m10-8 3 7', ice, 4))));
  return sprite;
}

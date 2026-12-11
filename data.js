/* Shelf — sample data.
   Everything here is made up for the UI preview: files, sizes, dates, people and connections.
   Other people use example.com addresses so nothing can be mistaken for a real account.
   Photos are seeded images from picsum.photos. Dates are relative to "now" so the
   timeline always has Today / This week / This month groups. */
window.SHELF_SAMPLE = () => {
  const now = Date.now();
  const H = 3600e3, D = 24 * H;
  const ago = (days, hours = 0) => now - days * D - hours * H;
  const MB = 1024 * 1024, KB = 1024;

  const me = { name: 'Joey Natale', email: 'joey@example.com' };
  const people = [
    { name: 'Maya Chen', email: 'maya.chen@example.com' },
    { name: 'Coach Rivera', email: 'coach.rivera@example.com' },
    { name: 'Sam Patel', email: 'sam.patel@example.com' },
    { name: 'Ava Brooks', email: 'ava.brooks@example.com' },
  ];

  const items = {};
  let n = 0;
  const add = (o) => {
    const id = o.id || ('i' + (++n));
    items[id] = Object.assign({ id, owner: 'me', starred: false, trashed: false, shares: [], link: 'restricted', linkPerm: 'view', color: null }, o, { id });
    return id;
  };
  const folder = (name, parent, color, modified, extra) => add(Object.assign({ type: 'folder', name, parent, color, modified }, extra));
  const file = (name, parent, kind, size, modified, extra) => add(Object.assign({ type: 'file', name, parent, kind, size, modified }, extra));

  // ---------- My Drive ----------
  const school = folder('School', 'root', '#4C8DFF', ago(0, 3), { id: 'f-school' });
  const swim = folder('Swim', 'root', '#4DBDB3', ago(1, 2), { id: 'f-swim',
    shares: [{ email: 'coach.rivera@example.com', name: 'Coach Rivera', perm: 'view' }] });
  const photos = folder('Photos', 'root', '#E0AE57', ago(0, 1), { id: 'f-photos' });
  const projects = folder('Projects', 'root', '#A58BEF', ago(3), { id: 'f-projects' });
  const music = folder('Music', 'root', '#E57FA6', ago(6), { id: 'f-music' });

  const chem = folder('Chemistry', school, null, ago(0, 3));
  const labs = folder('Lab reports', chem, null, ago(2), {
    shares: [{ email: 'maya.chen@example.com', name: 'Maya Chen', perm: 'edit' }] });
  const english = folder('English', school, null, ago(4));
  const math = folder('Math', school, null, ago(9));
  const meets = folder('Meet results', swim, null, ago(1, 2));
  const training = folder('Training', swim, null, ago(5));
  const summer = folder('Summer 2026', photos, null, ago(40));
  const swimPics = folder('Swim meets', photos, null, ago(2));
  const town = folder('Around town', photos, null, ago(0, 1));
  const shelfProj = folder('Shelf', projects, null, ago(0, 5));
  const playlists = folder('Playlists', music, null, ago(12));

  const doc = (title, ...paras) => ({ docTitle: title, body: paras });

  file('Welcome to Shelf.txt', 'root', 'text', 2 * KB, ago(0, 6), { starred: true, text:
`Welcome to Shelf.

This is a preview of the interface. Every file, folder, photo and person
here is sample data, held in this browser tab. Nothing is uploaded anywhere.

Try it:
- Drag a file onto a folder to move it.
- Right-click anything (or use the ••• button) for more actions.
- Drop files from your computer anywhere in Drive to upload them.
- Open Photos to see the timeline, albums and favorites.
- Open Settings from your profile at the bottom of the sidebar.` });
  file('Resume 2026.pdf', 'root', 'pdf', 184 * KB, ago(8), { link: 'anyone', linkPerm: 'view', ...doc('Joey Natale — Resume (sample)',
    'Sample resume used to show the PDF viewer.',
    'Education: High school, class of 2028. Coursework in chemistry, English and pre-calculus.',
    'Activities: Varsity swim team (freestyle and IM). Student web projects.',
    'Projects: Shelf, a Drive and Photos app. Daylight, a calendar. Letter, a mail client.') });

  file('Fall 2026 schedule.pdf', school, 'pdf', 96 * KB, ago(60), doc('Fall 2026 class schedule (sample)',
    'Period 1 — Chemistry, Room 214', 'Period 2 — English, Room 108', 'Period 3 — Pre-calculus, Room 301',
    'Period 4 — Lunch', 'Period 5 — History, Room 112', 'Period 6 — Study hall'));
  file('Course notes.txt', school, 'text', 6 * KB, ago(0, 3), { text:
`Course notes (sample)

Chemistry
- Unit 4: stoichiometry. Mole ratios come from the balanced equation.
- Lab next week: limiting reagent.

English
- Essay draft due Friday. Thesis first, then three body paragraphs.

Math
- Practice set 7, problems 1–20 (odd).` });
  file('Stoichiometry notes.txt', chem, 'text', 4 * KB, ago(1), { text:
`Stoichiometry (sample notes)

1. Balance the equation.
2. Convert grams to moles.
3. Use the mole ratio.
4. Convert back to grams.

Example: 2 H2 + O2 -> 2 H2O` });
  file('Periodic table.png', chem, 'image', 1.8 * MB, ago(30), { seed: 'shelf-ptable', w: 1600, h: 1000, inPhotos: false });
  file('Lab 3 - Reaction rates.docx', labs, 'doc', 412 * KB, ago(2));
  file('Lab 4 - Limiting reagent.docx', labs, 'doc', 388 * KB, ago(0, 8), { starred: true });
  file('Lab data.xlsx', labs, 'sheet', 92 * KB, ago(2));
  file('Essay draft - The Great Gatsby.docx', english, 'doc', 64 * KB, ago(4));
  file('Reading list.txt', english, 'text', 1 * KB, ago(20), { text:
`Reading list (sample)

- The Great Gatsby
- Of Mice and Men
- The Crucible
- Fahrenheit 451` });
  file('Practice set 7.pdf', math, 'pdf', 220 * KB, ago(9), doc('Practice set 7 (sample)',
    '1. Simplify (x² − 9) / (x − 3).', '3. Solve 2x + 5 = 17.', '5. Find the slope between (1, 2) and (4, 11).',
    '7. Expand (x + 4)².', '9. Solve x² − 5x + 6 = 0.'));
  file('Season goals.txt', swim, 'text', 1 * KB, ago(15), { starred: true, text:
`Season goals (sample)

- 200 free under 1:55
- 100 fly under 58
- Make the regional relay
- Two morning practices a week` });
  file('Practice plan - December.pdf', swim, 'pdf', 140 * KB, ago(1, 2), doc('December practice plan (sample)',
    'Mon — Aerobic base: 10 × 200 on 2:40', 'Tue — Kick and drills: 20 × 50', 'Wed — Threshold: 5 × 400 descend',
    'Thu — Recovery: 3000 easy, technique focus', 'Fri — Race pace: 16 × 50 at 200 pace', 'Sat — Meet or time trial'));
  file('200 free - Regionals.mp4', meets, 'video', 812 * MB, ago(1, 2));
  file('Regionals results.pdf', meets, 'pdf', 310 * KB, ago(1, 3), doc('Regionals — results (sample)',
    '200 Freestyle — 1:56.84 (season best)', '100 Butterfly — 59.12', '200 Medley Relay — 3rd place'));
  file('Dryland workout.pdf', training, 'pdf', 120 * KB, ago(5), doc('Dryland workout (sample)',
    'Warm-up: 5 minutes jump rope', 'Circuit × 3: 15 push-ups, 20 squats, 30-second plank, 10 pull-ups', 'Cool-down: stretch 10 minutes'));
  file('Split times.xlsx', training, 'sheet', 48 * KB, ago(5));
  file('Shelf spec.txt', shelfProj, 'text', 9 * KB, ago(0, 5), { starred: true, text:
`Shelf — v1 spec (sample notes)

UI only: no backend, no real storage, no real auth.
Sidebar: My Drive, Photos, Shared with me, Starred, Recent, Trash.
Storage meter and profile at the bottom.
Settings: a centered dialog with General, Storage, Sharing,
Domains, Connections (MCP), Appearance and About.` });
  file('Shelf sketch.png', shelfProj, 'image', 2.2 * MB, ago(0, 5), { seed: 'shelf-sketch', w: 1600, h: 1067, inPhotos: false });
  file('Website ideas.txt', projects, 'text', 2 * KB, ago(3), { text:
`Website ideas (sample)

- A page for swim times
- A simple portfolio
- A study timer` });
  file('Portfolio.pdf', projects, 'pdf', 1.4 * MB, ago(18), doc('Portfolio (sample)',
    'Shelf — Drive and Photos, UI preview.', 'Daylight — calendar and tasks.', 'Letter — a calm mail client.'));
  file('Project archive.zip', projects, 'zip', 778 * MB, ago(45));
  file('Warm-up mix.mp3', music, 'audio', 8.4 * MB, ago(6));
  file('Race day.mp3', music, 'audio', 7.1 * MB, ago(6));
  file('Focus - study session.mp3', music, 'audio', 92 * MB, ago(21));
  file('Road trip.m3u', playlists, 'text', 1 * KB, ago(12), { text: '#EXTM3U\n# Sample playlist\nWarm-up mix.mp3\nRace day.mp3' });
  file('Jazz band recording.mp4', music, 'video', 640 * MB, ago(70));

  // ---------- Photos (seeded picsum images) ----------
  // [folder, days ago, hours ago, portrait?]
  const shots = [
    [town, 0, 1], [town, 0, 2, 1], [town, 0, 4], [swimPics, 0, 6],
    [swimPics, 1, 2], [swimPics, 1, 3, 1], [town, 2, 5], [town, 3, 1], [swimPics, 4, 2], [town, 5, 7, 1], [town, 6, 3],
    [town, 9, 2], [swimPics, 11, 4], [town, 13, 1, 1], [town, 16, 6], [swimPics, 19, 2], [town, 22, 3], [town, 25, 8, 1], [town, 28, 2],
    [summer, 38, 3], [summer, 41, 2, 1], [summer, 44, 5], [summer, 47, 4], [summer, 52, 1], [summer, 55, 6, 1], [summer, 58, 2], [summer, 61, 3],
    [summer, 72, 2], [summer, 80, 4, 1], [summer, 95, 1], [summer, 104, 3],
  ];
  const photoIds = shots.map(([parent, d, h, portrait], i) => {
    const num = String(i + 1).padStart(4, '0');
    const w = portrait ? 1067 : 1600, hgt = portrait ? 1600 : 1067;
    return file(`IMG_${num}.jpg`, parent, 'image', Math.round((2.6 + ((i * 37) % 23) / 10) * MB), ago(d, h),
      { seed: 'shelf-' + (i + 11), w, h: hgt, starred: [0, 4, 9, 14, 20, 24].includes(i) });
  });

  // ---------- Shared with me ----------
  const sharedLab = folder('Chem lab group', null, null, ago(1, 4), { sharedWithMe: true, owner: 'maya.chen@example.com', myPerm: 'edit', sharedAt: ago(1, 4) });
  file('Group lab plan.docx', sharedLab, 'doc', 58 * KB, ago(1, 4), { sharedWithMe: true, owner: 'maya.chen@example.com', myPerm: 'edit' });
  file('Data table.xlsx', sharedLab, 'sheet', 33 * KB, ago(1, 5), { sharedWithMe: true, owner: 'maya.chen@example.com', myPerm: 'edit' });
  file('2027 meet schedule.pdf', null, 'pdf', 150 * KB, ago(2), { sharedWithMe: true, owner: 'coach.rivera@example.com', myPerm: 'view', sharedAt: ago(2),
    ...doc('2027 meet schedule (sample)', 'Jan 10 — Dual meet, home', 'Jan 24 — Invitational, away', 'Feb 7 — Conference', 'Feb 21 — Regionals') });
  const teamPics = folder('Team photos', null, null, ago(3), { sharedWithMe: true, owner: 'coach.rivera@example.com', myPerm: 'view', sharedAt: ago(3) });
  file('Team photo.jpg', teamPics, 'image', 3.4 * MB, ago(3), { seed: 'shelf-team', w: 1600, h: 1067, sharedWithMe: true, owner: 'coach.rivera@example.com', myPerm: 'view', inPhotos: false });
  file('Relay finish.jpg', teamPics, 'image', 3.1 * MB, ago(3), { seed: 'shelf-relay', w: 1600, h: 1067, sharedWithMe: true, owner: 'coach.rivera@example.com', myPerm: 'view', inPhotos: false });
  file('Study guide - Unit 4.pdf', null, 'pdf', 260 * KB, ago(5), { sharedWithMe: true, owner: 'sam.patel@example.com', myPerm: 'view', sharedAt: ago(5),
    ...doc('Unit 4 study guide (sample)', 'Know the mole ratio steps.', 'Practice limiting reagent problems.', 'Review percent yield.') });
  file('Band setlist.txt', null, 'text', 1 * KB, ago(7), { sharedWithMe: true, owner: 'ava.brooks@example.com', myPerm: 'edit', sharedAt: ago(7), text:
`Winter concert setlist (sample)

1. Opener
2. Ballad
3. Feature solo
4. Closer` });

  const albums = [
    { id: 'a1', name: 'Summer 2026', photos: photoIds.slice(19, 27), created: ago(40) },
    { id: 'a2', name: 'Swim season', photos: [photoIds[3], photoIds[4], photoIds[5], photoIds[8], photoIds[12], photoIds[15]], created: ago(10) },
  ];

  return { me, people, items, albums, version: 1 };
};

window.SHELF_SETTINGS = () => ({
  name: 'Joey Natale',
  startPage: 'drive',
  defaultLayout: 'grid',
  confirmForever: true,
  showExtensions: true,
  defaultPerm: 'view',
  defaultLink: 'restricted',
  thumbSize: 'comfortable',
  reduceMotion: false,
  theme: 'dark',
  domains: [
    { domain: 'files.joeynatale28.com', status: 'pending', token: 'shelf-verify-7f3k2q9d', added: Date.now() - 2 * 864e5, primary: false },
  ],
  connections: [
    { id: 'c-muse', name: 'Muse', kind: 'Assistant', grants: { read: true, write: false }, added: Date.now() - 12 * 864e5, lastUsed: Date.now() - 2 * 3600e3, status: 'active' },
  ],
  log: [
    { t: Date.now() - 2 * 3600e3, who: 'Muse', text: 'Listed files in School' },
    { t: Date.now() - 2 * 3600e3 - 60e3, who: 'Muse', text: 'Read “Course notes.txt”' },
    { t: Date.now() - 26 * 3600e3, who: 'Muse', text: 'Searched for “lab report”' },
    { t: Date.now() - 3 * 864e5, who: 'You', text: 'Turned off Write for Muse' },
    { t: Date.now() - 12 * 864e5, who: 'You', text: 'Connected Muse with Read and Write' },
  ],
});

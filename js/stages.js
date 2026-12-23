/* ── The season, stage by stage ────────────────────────────────────────
   Everything a stage is: its road, its weather, what you are asked to do and
   what gets said on the radio. No code in here that draws or drives.

   sections: [metres, degrees turned (+ right), metres climbed, {tunnel}]
   goal:     collect | clock | fragile | rival
   pace:     m/s the checkpoint clock expects. Higher is meaner.
   par:      seconds for the time star, in the stage's own rig.

   show:     the job at the end of the road, and where. venues.js builds it.

   The shows are real ones Harvest has worked. ⚠️ This page is public: only
   use shows the public already knows about, never a private client's event.
   ⚠️ The people are invented on purpose. Nobody at Harvest should find
   themselves in here by accident.
   ───────────────────────────────────────────────────────────────────── */
export const CAST = {
  dot:   { name: 'Dot', role: 'Dispatch', skin: '#e0ab86', hair: '#b9c0cc', shirt: '#2a8c68', style: 'bun', glasses: true, headset: true },
  gus:   { name: 'Gus', role: 'Shop foreman', skin: '#8d5a3c', hair: '#20242b', shirt: '#c07800', style: 'cap', beard: true },
  vance: { name: 'Vance', role: 'Blackout AV', skin: '#e8c3a4', hair: '#101216', shirt: '#17181d', style: 'slick', shades: true },
  client:{ name: 'Ms. Halloway', role: 'Show producer', skin: '#c98f6b', hair: '#5a2f22', shirt: '#7a2f4d', style: 'bob', earrings: true },
};

export const STAGES = [
  {
    id: 'yard', name: 'The Yard', time: 'January', show: ['Load-out at the shop', 'Harvest Productions'], rig: 'forklift', theme: 'yard', seed: 11,
    half: 8, grip: 1, pace: 29, par: 57, goal: 'collect', need: 14,
    task: 'Pick up 14 road cases and get them back to the dock before the clock runs out.',
    sections: [[170,0,0],[140,42,0],[130,-66,3],[150,0,-3],[150,84,0],[190,-28,5],[130,-78,0],[180,0,-5],
      [150,72,0],[150,-58,0],[240,24,4],[140,-64,-4],[150,50,0],[240,0,0]],
    ramps: [{ s: 610, len: 14, h: 1.6, d: -3, w: 5 }, { s: 1130, len: 14, h: 2, d: 0, w: 6 }, { s: 1700, len: 14, h: 1.8, d: 3.5, w: 5 }],
    traffic: { gapM: 210, v: [8, 13], mix: ['forklift', 'scissor', 'cart'] },
    props: 'cone barrel pallet case',
    intro: [
      ['dot', 'Morning. Biggest season we\'ve ever booked, and three of our trucks won\'t start. Somebody pulled the batteries overnight.'],
      ['gus', 'They opened the gate too. There are road cases rolling around all over the yard.'],
      ['dot', 'First truck leaves in an hour. Take the forklift and bring back every case you can.'],
    ],
    radio: [
      [0.12, 'gus', 'Hold DRIFT through a corner. It fills your HUSTLE, and BOOST spends it.'],
      [0.42, 'gus', 'Tilt ramps are fine. Land it straight and I\'ll pretend I didn\'t see.'],
      [0.75, 'dot', 'Dock doors are open. Keep it moving.'],
    ],
    win: [
      ['gus', 'That\'s the lot. Whoever did this left a business card in my shop.'],
      ['dot', 'Blackout AV. Vance. He bid on every show we\'ve got this year, and he lost every one.'],
      ['gus', 'So he\'s going to make sure we don\'t make any of them. Lovely.'],
    ],
    lose: [['gus', 'We can\'t roll without those cases. Go again.']],
  },
  {
    id: 'downtown', name: 'Rush Hour', time: 'Later in January', show: ['United Soccer Coaches Convention', 'Kansas City Convention Center'], rig: 'van', theme: 'downtown', seed: 23,
    half: 10.5, grip: 1, pace: 41, par: 71, goal: 'clock',
    task: 'Cross downtown to the Convention Center. Each truss gate adds time to the clock.',
    sections: [[240,0,0],[170,52,0],[200,0,8],[160,-72,0],[260,0,-8],[190,38,4],[170,-58,0],[300,0,6],[160,78,-4],
      [180,-44,0],[340,0,-6],[180,-62,0],[170,66,5],[260,0,-5],[210,-34,0],[300,0,0]],
    ramps: [{ s: 1540, len: 16, h: 2, d: 6, w: 5.5 }, { s: 2620, len: 16, h: 2.2, d: -6, w: 5.5 }],
    traffic: { gapM: 62, v: [15, 22], mix: ['car', 'car', 'car', 'taxi', 'van', 'bus', 'boxtruck'] },
    props: 'cone barrel case',
    intro: [
      ['dot', 'United Soccer Coaches. Thousands of coaches, one Convention Center, and the last of the audio is in your van.'],
      ['client', 'I have a keynote in twenty minutes and a microphone in zero.'],
      ['dot', 'It\'s rush hour. Shave past traffic and you\'ll build hustle. Hit it and you\'ll build paperwork.'],
    ],
    radio: [
      [0.1, 'dot', 'Tuck in behind somebody and draft them.'],
      [0.45, 'dot', 'Vance is at the dock telling them we cancelled. They\'re stalling him.'],
      [0.8, 'dot', 'Look for the four pylons. You can\'t miss Bartle Hall. Please don\'t hit it.'],
    ],
    win: [
      ['client', 'Sound works. A thousand coaches just blew their whistles at once to say thank you.'],
      ['dot', 'One down. Vance is standing in the crosswalk. He looks upset.'],
    ],
    lose: [['client', 'The keynote is being delivered through a traffic cone. Try that again.']],
  },
  {
    id: 'prairie', name: 'Flint Hills', time: 'June', show: ['Symphony in the Flint Hills', 'A pasture, Kansas'], rig: 'boxtruck', theme: 'prairie', seed: 37,
    half: 9, grip: 1, pace: 44, par: 80, goal: 'fragile', keep: 40,
    task: 'Bring the concert grand to the prairie with at least 40% of the cargo intact.',
    sections: [[260,0,0],[240,-38,14],[200,30,-16],[280,0,18],[220,48,-18],[260,-54,10],[240,0,-14],[220,-46,16],[200,58,-12],
      [320,0,20],[240,36,-22],[230,-50,8],[260,0,14],[220,44,-18],[260,-30,0],[300,0,0]],
    ramps: [{ s: 1960, len: 18, h: 1.8, d: 5, w: 6 }],
    traffic: { gapM: 130, v: [17, 24], mix: ['car', 'tractor', 'boxtruck', 'van'], oncoming: 0.45 },
    props: 'bale barrel cone',
    intro: [
      ['client', 'A full orchestra, in a pasture, at sunset. It is the loveliest show of the year and it has no piano.'],
      ['client', 'Yours is one hundred and forty years old. It has survived two wars and my mother.'],
      ['dot', 'Easy on the crests. Every hard landing breaks something.'],
    ],
    radio: [
      [0.1, 'dot', 'Two-way road out there. The left side is somebody else\'s.'],
      [0.4, 'client', 'I can hear it playing. Why is it playing?'],
      [0.78, 'gus', 'White shell on the horizon. That\'s you. Mind the cows.'],
    ],
    win: [
      ['client', 'It is a quarter-tone flat and it has a bird in it. I will allow it.'],
      ['gus', 'Nothing like that sunset. Now tell the driver to look out the back window.'],
    ],
    lose: [['client', 'That is not a piano. That is firewood with opinions.']],
  },
  {
    id: 'storm', name: 'Storm Chasers', time: 'Still June', show: ['Shakespeare in the Park', 'Kansas City'], rig: 'van', theme: 'storm', seed: 41,
    half: 9, grip: 0.8, wet: true, pace: 39.5, par: 71, goal: 'clock',
    task: 'Outrun the storm to the park. The road is wet, the wind pulls, and the bridge is out.',
    sections: [[240,0,0],[220,34,6],[200,-48,-6],[260,0,6],[200,56,0],[220,-40,-8],[300,0,4],[260,0,0],[210,46,8],
      [200,-60,-8],[240,30,0],[260,0,8],[220,-36,-6],[210,48,-2],[320,0,0]],
    ramps: [{ s: 1830, len: 22, h: 3.4, gap: 30 }],
    puddles: 15, tornado: true, rolling: 'bale',
    traffic: { gapM: 170, v: [15, 20], mix: ['car', 'van', 'tractor'] },
    props: 'bale barrel sign',
    intro: [
      ['dot', 'Shakespeare in the Park is tonight, and that\'s a tornado between you and the park.'],
      ['gus', 'Water\'s standing on the road, so lift before the corners. Oh, and the bridge washed out this morning.'],
      ['dot', 'There\'s a boat ramp. Gus did the math.'],
      ['gus', 'I did most of the math.'],
    ],
    radio: [
      [0.12, 'dot', 'It pulls you in. Steer against it.'],
      [0.42, 'gus', 'Bridge coming up! Full send, dead straight. Do NOT lift.'],
      [0.62, 'gus', 'HA! The math was good!'],
      [0.82, 'client', 'They\'re doing The Tempest. Nobody is acting.'],
    ],
    win: [
      ['client', 'The rain stopped on the first line. The audience thinks that was you. Say nothing.'],
      ['dot', 'The van has a cow-shaped dent in it.'],
    ],
    lose: [['dot', 'It\'s caught you. Get back in and go again.']],
  },
  {
    id: 'ozark', name: 'Teton Pass', time: 'July', show: ['Grand Teton Music Festival', 'Jackson Hole, Wyoming'], rig: 'boxtruck', theme: 'ozark', seed: 53,
    half: 8, grip: 0.96, pace: 38, par: 77, goal: 'fragile', keep: 40,
    task: 'Bring the stage deck over Teton Pass. Watch for falling rock.',
    sections: [[220,0,6],[190,-62,14],[180,70,12],[200,-52,10],[170,88,8],[220,0,10],[190,-78,6],[240,0,-6,{tunnel:1}],[200,40,-8,{tunnel:1}],
      [180,-74,-14],[190,82,-12],[200,-56,-14],[240,24,-10],[180,-70,-8],[190,64,-6],[300,0,0]],
    ramps: [],
    rolling: 'rock', traffic: { gapM: 170, v: [14, 19], mix: ['car', 'boxtruck', 'van'], oncoming: 0.35 },
    props: 'barrel cone sign',
    intro: [
      ['dot', 'Grand Teton Music Festival, week one. That\'s a thousand miles, and you\'ve done nine hundred and ninety-seven.'],
      ['gus', 'Last three are the pass. She\'s heavy and she\'s tall. Slow in, drift the middle, fast out.'],
    ],
    radio: [
      [0.08, 'gus', 'Rocks! If you see one rolling, go behind it, not in front.'],
      [0.45, 'dot', 'Tunnel. Lights on. I may lose y—'],
      [0.66, 'vance', 'Nice evening for a drive. Shame about your batteries in January.'],
      [0.8, 'dot', 'He followed us to WYOMING? Ignore him. All downhill from here.'],
    ],
    win: [
      ['gus', 'Deck\'s down the hill in one piece. That\'s a proper bit of driving.'],
      ['client', 'The mountains are real, yes? Somebody asked me if we brought them.'],
    ],
    lose: [['gus', 'There\'s deck all over that mountain. Once more.']],
  },
  {
    id: 'interstate', name: 'Blackout', time: 'August 16', show: ['816 Day', 'KC Live'], rig: 'van', theme: 'neon', seed: 67,
    half: 12, grip: 1, pace: 40, par: 86, goal: 'rival',
    task: 'Race Vance to KC Live. Be first across the line.',
    rivals: [{ name: 'Vance', rig: 'blackout', v: 48, mean: 0.8 }],
    sections: [[320,0,0],[260,40,0],[240,-52,8],[360,0,-8],[230,62,0],[240,-38,10],[280,0,-10],[230,-66,0],[230,54,6],[400,0,-6],
      [240,48,0],[250,-44,8],[320,0,-8],[230,-50,0],[240,42,0],[360,0,0]],
    ramps: [{ s: 1130, len: 18, h: 2.4, d: 7, w: 7 }, { s: 2740, len: 18, h: 2.6, d: -7, w: 7 }],
    traffic: { gapM: 85, v: [20, 28], mix: ['car', 'car', 'bus', 'boxtruck', 'van', 'taxi'] },
    props: 'barrel cone',
    intro: [
      ['vance', 'Harvest. Cute van. I\'m about to tell KC Live you never showed, and then I\'m going to light 816 Day myself.'],
      ['dot', 'It\'s Kansas City\'s own birthday party and he\'s ten minutes away. So are you. Don\'t let him get there first.'],
      ['vance', 'Lights out, sweetheart.'],
    ],
    radio: [
      [0.08, 'gus', 'Get in his draft, then sling past him.'],
      [0.3, 'vance', 'Oops. Dropped something.'],
      [0.55, 'dot', 'He throws cable spools. Of course he throws cable spools.'],
      [0.85, 'dot', 'I can hear the crowd from here. Everything you have left, use it now!'],
    ],
    win: [
      ['gus', 'Listen to that crowd! Best stage in the city.'],
      ['vance', 'This isn\'t over. I know people at Municipal.'],
    ],
    lose: [['vance', 'Tell Dot I said hi.']],
  },
  {
    id: 'tunnels', name: 'Back of House', time: 'November', show: ['DII Volleyball National Championships', 'Municipal Auditorium'], rig: 'forklift', theme: 'tunnels', seed: 79,
    half: 6.5, grip: 1.03, pace: 33, par: 64, goal: 'clock',
    task: 'Get through the service tunnels to the arena floor. Grab clocks for extra seconds.',
    sections: [[130,0,0],[110,88,0],[120,0,-4],[110,-90,0],[140,0,4],[110,-86,0],[130,46,0],[150,0,-5],[110,92,0],[110,-60,0],[160,0,5],
      [110,-88,0],[110,74,0],[170,0,-3],[110,84,0],[120,-80,0],[130,0,3],[110,60,0],[120,-72,0],[200,0,0]].map(s => [...s, { tunnel: 1 }]),
    ramps: [{ s: 700, len: 12, h: 1.4, d: 0, w: 5 }, { s: 1560, len: 12, h: 1.6, d: 0, w: 5 }],
    traffic: { gapM: 120, v: [7, 12], mix: ['cart', 'forklift', 'scissor'] },
    props: 'case case pallet cone', clocks: 6,
    intro: [
      ['dot', 'National championships at Municipal. The dock is blocked by six Blackout trucks, all with flat tires. What a coincidence.'],
      ['gus', 'There\'s a way in underneath. It\'s tight, and it\'s all right angles. Take the forklift.'],
    ],
    radio: [
      [0.1, 'gus', 'Every corner down there is a drift corner.'],
      [0.5, 'client', 'I have twelve very tall athletes and no scoreboard. They are looking at me.'],
      [0.85, 'gus', 'I can see your lights! Straight out onto the floor!'],
    ],
    win: [
      ['gus', 'Rig\'s flying, scoreboard\'s up, first serve in two minutes.'],
      ['client', 'Someone has offered you a spot on the team. I said you were busy.'],
      ['dot', 'One show left. It\'s the big one.'],
    ],
    lose: [['client', 'They are keeping score on a pizza box. Hurry.']],
  },
  {
    id: 'showtime', name: 'Showtime', time: 'Closing night', show: ['Crescendo', 'Nelson-Atkins Museum of Art'], rig: 'boxtruck', theme: 'plaza', seed: 97,
    half: 11, grip: 1, pace: 46, par: 95, goal: 'rival',
    task: 'Last show. Beat all of Blackout AV to the museum lawn.',
    rivals: [{ name: 'Rook', rig: 'van', v: 42, mean: 0.4 }, { name: 'Dutch', rig: 'boxtruck', v: 44.5, mean: 0.6 }, { name: 'Vance', rig: 'blackout', v: 47.5, mean: 0.8 }],
    sections: [[320,0,0],[220,58,6],[210,-64,0],[300,0,-6],[210,72,0],[220,-50,8],[260,0,-8],[210,-76,0],[220,60,0],[340,0,10],
      [220,-46,-10],[210,70,0],[280,0,6],[220,-58,-6],[210,52,0],[240,-40,0],[260,0,5],[230,36,-5],[420,0,0]],
    ramps: [{ s: 1010, len: 18, h: 2.4, d: -6, w: 7 }, { s: 2230, len: 20, h: 2.8, d: 0, w: 8 }, { s: 3560, len: 18, h: 2.6, d: 6, w: 7 }],
    traffic: { gapM: 105, v: [17, 24], mix: ['car', 'taxi', 'bus', 'car', 'van'] },
    props: 'barrel cone case',
    intro: [
      ['client', 'Crescendo, at the Nelson. Every musician in the building is waiting on one truck. Yours.'],
      ['vance', 'One truck is easy to stop. Boys? Block the road.'],
      ['dot', 'Every light on the Plaza is on tonight. Bring it home.'],
    ],
    radio: [
      [0.06, 'gus', 'You outweigh every one of them. Lean on \'em.'],
      [0.35, 'client', 'The guests are being seated.'],
      [0.6, 'dot', 'Nine minutes. I can see you on the map.'],
      [0.84, 'gus', 'Shuttlecocks on the lawn! That\'s the Nelson. GO, GO, GO!'],
    ],
    win: [
      ['client', 'On the dot. I never doubted you. Do not check that with anyone.'],
      ['gus', 'Eight shows, one season, and we made every single one. Somebody buy that driver a coffee.'],
      ['vance', '...Are you hiring?'],
      ['dot', 'Good work this year. Load-out\'s at eleven.'],
    ],
    lose: [['vance', 'Lights out.']],
  },
];
export const stageById = id => STAGES.find(s => s.id === id);

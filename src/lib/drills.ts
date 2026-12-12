/** Warm-up, shoulder-care and cool-down drills that aren't skills in the tree. */
export interface DrillInfo {
  id: string;
  name: string;
  howTo: string;
  cues: string[];
  /** YouTube search for a demo. */
  demo: string;
}

export const DRILLS: DrillInfo[] = [
  {
    id: 'jog',
    name: 'Jog in place or jumping jacks',
    howTo: 'Jog on the spot or do jumping jacks at an easy pace until you feel warm and your breathing picks up a little.',
    cues: ['Stay light on your feet', 'Swing your arms', 'Easy pace; this is just to get warm'],
    demo: 'jumping jacks proper form',
  },
  {
    id: 'arm-circles',
    name: 'Arm circles',
    howTo: 'Stand tall with your arms straight out to the sides. Draw circles with your arms, small at first and then bigger, forward and then backward.',
    cues: ['Arms straight', 'Ribs down, no arching', 'Grow the circles gradually'],
    demo: 'arm circles warm up',
  },
  {
    id: 'cat-cow',
    name: 'Cat-cow',
    howTo: 'On hands and knees, slowly round your back up toward the ceiling and tuck your chin (cat). Then let your belly sink and lift your chest and tailbone (cow). Move with your breath.',
    cues: ['Hands under shoulders, knees under hips', 'Move slowly, one part of the spine at a time', 'Breathe out as you round'],
    demo: 'cat cow stretch',
  },
  {
    id: 'wrist-prep',
    name: 'Wrist circles and palm rocks',
    howTo: 'Interlace your fingers and roll your wrists in circles. Then go on hands and knees with your palms flat and gently rock forward and back and side to side, first with fingers forward, then turned out, then pointing back at your knees.',
    cues: ['Gentle, never painful', 'Keep your palms flat as you rock', 'Do a bit more before handstand and planche work'],
    demo: 'wrist warm up calisthenics',
  },
  {
    id: 'scap-push-up',
    name: 'Scapular push-ups',
    howTo: 'In the top of a push-up with straight arms, let your chest sink so your shoulder blades squeeze together, then push the floor away so they spread apart. Only your shoulder blades move.',
    cues: ['Elbows stay locked', 'Body stays straight', 'Slow and controlled'],
    demo: 'scapular push up',
  },
  {
    id: 'hang-prep',
    name: 'Dead hang and scap pulls',
    howTo: 'Hang from the bar with straight arms for about 20 seconds, then do a few scapular pull-ups: pull your shoulders down away from your ears without bending your elbows, then relax.',
    cues: ['Full grip, thumbs around the bar', 'Shoulders down, not shrugged', 'Easy effort, just waking up'],
    demo: 'scapular pull up',
  },
  {
    id: 'squat-prep',
    name: 'Deep squat with knee pushes',
    howTo: 'Sink into a deep squat with your heels down. Put your elbows inside your knees and gently push them out while you shift your weight slowly from side to side.',
    cues: ['Heels stay down', 'Chest up', 'Hold a door frame if you tip backward'],
    demo: 'deep squat hold mobility',
  },
  {
    id: 'easy-walk',
    name: 'Easy walk or light movement',
    howTo: 'Walk around, march on the spot or move easily for a couple of minutes so your body is warm before you stretch.',
    cues: ['Easy pace', 'Roll your shoulders and neck as you go'],
    demo: 'gentle warm up before stretching',
  },
  {
    id: 'ytw',
    name: 'Prone Y-T-W raises',
    howTo: 'Lie face down with your forehead on a folded towel. Lift your straight arms a few centimetres off the floor in a Y (overhead and out), lower them, then in a T (straight out to the sides), then in a W (elbows bent and pulled back toward your ribs). Pause for a second at the top of each.',
    cues: ['Thumbs point up', 'Squeeze your shoulder blades back and down', 'No weight needed; slow beats high'],
    demo: 'prone Y T W raises',
  },
  {
    id: 'external-rotation',
    name: 'Side-lying external rotation',
    howTo: 'Lie on your side with a rolled towel between your top elbow and your ribs, elbow bent to 90° and forearm across your stomach. Keeping the elbow on the towel, turn the forearm up toward the ceiling, pause, and lower slowly. A water bottle in your hand makes it harder.',
    cues: ['Elbow stays against your side', 'About 3 seconds down', 'Light is right: this is for the small rotator cuff muscles'],
    demo: 'side lying external rotation',
  },
  {
    id: 'wall-slide',
    name: 'Wall slides',
    howTo: 'Stand with your back against a wall, feet a small step away, and press your forearms and the backs of your hands to the wall, elbows bent at shoulder height like a W. Slide your arms up the wall as far as you can while they stay in contact, then pull them back down, squeezing your shoulder blades down.',
    cues: ['Ribs down, lower back close to the wall', 'Shoulders away from your ears', 'Only as high as you can keep contact'],
    demo: 'wall slides shoulder exercise',
  },
  {
    id: 'prone-swimmer',
    name: 'Prone swimmers',
    howTo: 'Lie face down with your forehead on a folded towel and your arms overhead, lifted a few centimetres off the floor. Sweep them out to the sides and down until your hands reach your lower back, bending your elbows at the end, then sweep back to overhead without touching the floor.',
    cues: ['Arms stay off the floor the whole time', 'Shoulder blades back and down', 'Slow and smooth'],
    demo: 'prone swimmers shoulder exercise',
  },
  {
    id: 'wrist-push-up',
    name: 'Wrist push-ups',
    howTo: 'On hands and knees with your palms flat and fingers forward, lean your weight over your hands and lift the heels of your hands off the floor, rolling up onto your fingers and the front of your palms, then lower slowly. Then turn your hands over and do a few gently on the backs of your hands.',
    cues: ['Start with little weight and add more as it gets easy', 'Slow and controlled', 'Stop if anything pinches'],
    demo: 'wrist push ups handstand prep',
  },
  {
    id: 'forearm-extensor-stretch',
    name: 'Forearm extensor stretch',
    howTo: 'Hold one arm straight in front of you, palm down. With the other hand, gently bend the wrist down and pull the back of the hand toward you until you feel a stretch along the top of the forearm.',
    cues: ['Elbow straight', 'Make a loose fist for a deeper stretch', 'Gentle, never painful'],
    demo: 'forearm extensor stretch',
  },
  {
    // The cool-down now uses the chest stretch in the tree; this stays for workouts saved before.
    id: 'doorway-chest-stretch',
    name: 'Doorway chest stretch',
    howTo: 'Put your forearm against a door frame with the elbow at shoulder height. Step through with the same-side foot and turn your chest away until you feel a stretch across the chest and the front of the shoulder.',
    cues: ['Elbow at shoulder height', 'Keep the shoulder down, away from your ear', 'Breathe and relax into it'],
    demo: 'doorway chest stretch',
  },
  {
    id: 'childs-pose',
    name: 'Child’s pose, arms reaching forward',
    howTo: 'Kneel, sit back on your heels and fold forward. Walk your hands as far forward as you can with straight arms and let your chest sink toward the floor.',
    cues: ['Hips back toward your heels', 'Arms long, palms down', 'Relax your neck and breathe into your back'],
    demo: 'child pose arms extended lat stretch',
  },
  {
    id: 'butterfly',
    name: 'Butterfly stretch',
    howTo: 'Sit with the soles of your feet together and your knees falling out to the sides. Hold your feet, sit tall and gently fold forward from your hips.',
    cues: ['Back long', 'Let gravity lower your knees; don’t push them', 'Feet closer to you is a deeper stretch'],
    demo: 'butterfly stretch',
  },
  {
    id: 'cobra',
    name: 'Cobra stretch',
    howTo: 'Lie face down with your hands under your shoulders. Press up to lift your chest while your hips stay on the floor, and look forward.',
    cues: ['Hips stay down', 'Shoulders away from your ears', 'Only as high as is comfortable for your lower back'],
    demo: 'cobra stretch',
  },
];

const BY_ID = new Map(DRILLS.map((d) => [d.id, d]));
const BY_NAME = new Map(DRILLS.map((d) => [d.name, d]));

export function findDrill(id: string): DrillInfo | undefined {
  return BY_ID.get(id);
}

/** Workouts saved before drills had ids only know the name. */
export function findDrillByName(name: string): DrillInfo | undefined {
  return BY_NAME.get(name);
}

export function demoUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

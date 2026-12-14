/**
 * One-shot: add deck image meta + meaning.en + first-sentence image.scene
 * to pt-PT.deck.everyday-actions.json for levels-style scene.* generation.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const path = join(root, 'content/v2/plan/pt-PT.deck.everyday-actions.json');

/** @type {Record<string, { meaning_en: string; scene: string }>} */
const META = {
  to_do: {
    meaning_en: 'to do / to make',
    scene:
      'a man at a workbench finishing a small daily task with tools on the table',
  },
  to_put: {
    meaning_en: 'to put / to place',
    scene: 'a man placing a black cable carefully into an open toolbox',
  },
  to_take_out: {
    meaning_en: 'to take out / to remove',
    scene: 'a man unplugging a plug from a wall socket in a workshop',
  },
  to_switch_on: {
    meaning_en: 'to switch on / to turn on',
    scene: 'a woman switching on a workshop machine at a control panel',
  },
  to_switch_off: {
    meaning_en: 'to switch off / to turn off',
    scene: 'a man turning off a light switch on a workshop wall',
  },
  to_open: {
    meaning_en: 'to open',
    scene: 'a man carefully opening a wooden crate with both hands',
  },
  to_close: {
    meaning_en: 'to close',
    scene: 'a woman closing a workshop window on a cold day',
  },
  to_use: {
    meaning_en: 'to use',
    scene: 'a worker putting on thick safety gloves before starting work',
  },
  to_take: {
    meaning_en: 'to take / to carry',
    scene: 'a man carrying a small box across a workshop floor',
  },
  to_bring: {
    meaning_en: 'to bring',
    scene: 'a colleague bringing two coffee cups into a classroom',
  },
  to_fix: {
    meaning_en: 'to fix / to arrange',
    scene: 'a man quickly fixing a loose hinge on a wooden box',
  },
  to_press: {
    meaning_en: 'to press / to push a button',
    scene: 'a finger pressing a green button on a machine panel',
  },
  to_turn: {
    meaning_en: 'to turn / to turn a corner',
    scene: 'a man at a corridor corner pointing right while checking directions',
  },
  to_mess_with: {
    meaning_en: 'to mess with / to touch',
    scene:
      'a man stepping back from open equipment with hands raised, not touching anything',
  },
  to_leave: {
    meaning_en: 'to leave / to leave behind',
    scene: 'a student leaving a backpack on a chair in a classroom',
  },
  to_start: {
    meaning_en: 'to start',
    scene: 'a worker checking a wall clock and starting the morning shift',
  },
  to_finish: {
    meaning_en: 'to finish',
    scene: 'a man putting the last piece into place on a workbench',
  },
  to_stop: {
    meaning_en: 'to stop',
    scene: 'a worker pausing mid-task, resting a hand on a toolbox',
  },
  to_wait: {
    meaning_en: 'to wait',
    scene: 'a man waiting patiently beside a closed workshop door',
  },
  to_try: {
    meaning_en: 'to try',
    scene: 'a woman trying again to fit a stubborn piece into a machine',
  },
  to_manage: {
    meaning_en: 'to manage / to succeed',
    scene: 'a man struggling and failing to open a stuck toolbox lid',
  },
  to_work_device: {
    meaning_en: 'to work (device) / to function',
    scene: 'a broken coffee machine with a blank screen on a counter',
  },
  to_need: {
    meaning_en: 'to need',
    scene: 'a worker calling a colleague over for help with a heavy box',
  },
  to_be_missing: {
    meaning_en: 'to be missing / to lack',
    scene: 'an open parts tray with one empty slot where a piece should be',
  },
  to_be_enough: {
    meaning_en: 'to arrive / to be enough',
    scene: 'a man arriving at a workshop door looking at a wall clock',
  },
  to_pass: {
    meaning_en: 'to pass / to hand over',
    scene: 'a man handing a key across a workbench to a colleague',
  },
  to_find: {
    meaning_en: 'to find',
    scene: 'a student searching a desk drawer for a missing pencil',
  },
  to_help: {
    meaning_en: 'to help',
    scene: 'a man helping a colleague lift a wooden crate',
  },
  to_write: {
    meaning_en: 'to write',
    scene: 'a student writing notes in an open notebook at a desk',
  },
  to_read: {
    meaning_en: 'to read',
    scene: 'a student reading a question on a worksheet before answering',
  },
  to_understand: {
    meaning_en: 'to understand',
    scene:
      'a confused student looking at a difficult word in a textbook',
  },
  to_show: {
    meaning_en: 'to show',
    scene: 'a teacher showing a student how to use a tool at a bench',
  },
  to_explain: {
    meaning_en: 'to explain',
    scene: 'a teacher explaining something slowly with hand gestures',
  },
  to_swap: {
    meaning_en: 'to swap / to replace',
    scene: 'a technician swapping a machine part for a new one',
  },
  to_change: {
    meaning_en: 'to change',
    scene: 'a student packing books to move to another classroom',
  },
  to_hold: {
    meaning_en: 'to hold',
    scene: 'a man steadying a tall ladder while someone climbs',
  },
  to_pull: {
    meaning_en: 'to pull',
    scene: 'a worker carefully pulling a cable through a wall opening',
  },
  to_push: {
    meaning_en: 'to push',
    scene: 'a woman pushing open a heavy workshop door',
  },
  to_tighten: {
    meaning_en: 'to tighten',
    scene: 'a man tightening a screw with a screwdriver on a wooden frame',
  },
  to_loosen: {
    meaning_en: 'to loosen',
    scene: 'a man loosening a screw on a machine panel first',
  },
  to_cut: {
    meaning_en: 'to cut',
    scene: 'a worker cutting a wire with wire cutters on a bench',
  },
  to_break: {
    meaning_en: 'to break',
    scene: 'a man looking apologetically at a broken glass on the floor',
  },
  to_assemble: {
    meaning_en: 'to assemble',
    scene: 'a man assembling a small table from wooden parts alone',
  },
  to_install: {
    meaning_en: 'to install',
    scene: 'a person installing an app on a phone held in both hands',
  },
  to_check: {
    meaning_en: 'to check / to verify',
    scene: 'a supervisor checking a clipboard list before work starts',
  },
  to_measure: {
    meaning_en: 'to measure',
    scene: 'a worker measuring a wall with a tape measure',
  },
  to_test: {
    meaning_en: 'to test',
    scene: 'a technician testing a device while a colleague waits nearby',
  },
  to_clean: {
    meaning_en: 'to clean',
    scene: 'a man wiping a workbench clean at the end of the day',
  },
  to_touch: {
    meaning_en: 'to touch',
    scene: 'a worker keeping hands away from exposed electrical wires',
  },
  to_put_away: {
    meaning_en: 'to put away / to store',
    scene: 'a man putting tools back into an open toolbox',
  },
  to_continue: {
    meaning_en: 'to continue',
    scene: 'a worker packing up, ready to continue the job tomorrow',
  },
  to_break_down: {
    meaning_en: 'to break down / to fail',
    scene: 'a broken-down car with the hood open at the roadside',
  },
  to_serve_purpose: {
    meaning_en: 'to be for / to serve a purpose',
    scene: 'a person holding up a strange tool and looking puzzled',
  },
  should: {
    meaning_en: 'should / ought to',
    scene: 'a man checking a schedule board about arriving at eight',
  },
  to_note_down: {
    meaning_en: 'to note down / to write down',
    scene: 'a student jotting a number into a notebook with a pencil',
  },
  to_mark: {
    meaning_en: 'to mark',
    scene: 'a worker marking a spot on wood with a pencil',
  },
  to_go_up: {
    meaning_en: 'to go up / to climb',
    scene: 'a man climbing a staircase in a workshop building',
  },
  to_go_down: {
    meaning_en: 'to go down',
    scene: 'a woman coming quickly down a staircase',
  },
  to_prepare: {
    meaning_en: 'to prepare',
    scene: 'a teacher laying out materials on a classroom table',
  },
  to_choose: {
    meaning_en: 'to choose',
    scene: 'a customer choosing one tool from two options on a counter',
  },
  to_fill: {
    meaning_en: 'to fill',
    scene: 'a person filling a water bottle from a tap',
  },
  to_ruin: {
    meaning_en: 'to ruin / to spoil',
    scene: 'a man looking sorry beside a damaged piece of equipment',
  },
  to_rotate: {
    meaning_en: 'to rotate / to turn',
    scene: 'a hand turning a dial on a machine to the left',
  },
  have_to: {
    meaning_en: 'to have to',
    scene: 'a worker checking a watch and packing to leave at five',
  },
  it_is_necessary: {
    meaning_en: 'it is necessary',
    scene: 'a supervisor pointing at a safety sign near wet floor',
  },
  not_allowed: {
    meaning_en: 'not allowed',
    scene:
      'a no-smoking sign on a workshop wall with a worker walking past',
  },
  first: {
    meaning_en: 'first',
    scene: 'a student reading rules on a board before starting an exercise',
  },
  then: {
    meaning_en: 'then / afterwards',
    scene: 'a worker finishing one task then starting the next on a bench',
  },
  before: {
    meaning_en: 'before',
    scene: 'a person washing hands at a sink before eating',
  },
  after: {
    meaning_en: 'after',
    scene: 'colleagues returning to a workbench after lunch',
  },
  until: {
    meaning_en: 'until',
    scene: 'a person waiting by a door, watching a wall clock',
  },
  careful: {
    meaning_en: 'careful!',
    scene: 'a worker warning another about a wet shiny floor',
  },
  carefully: {
    meaning_en: 'carefully',
    scene: 'hands carefully opening a fragile package on a table',
  },
  attention: {
    meaning_en: 'attention / look out',
    scene: 'a supervisor raising a hand to get the team’s attention',
  },
  done: {
    meaning_en: 'done / finished',
    scene: 'a worker wiping hands after finishing a repair, job done',
  },
  is_it_ready: {
    meaning_en: 'is it ready?',
    scene: 'a customer asking if an order is ready at a service counter',
  },
  it_works: {
    meaning_en: 'it works',
    scene: 'a relieved technician watching a machine run smoothly again',
  },
  it_is_broken: {
    meaning_en: 'it is broken',
    scene: 'a broken drill lying on a workbench with a cracked casing',
  },
  is_this_ok: {
    meaning_en: 'is this okay?',
    scene: 'an apprentice showing work to a supervisor for approval',
  },
  what_is_it_for: {
    meaning_en: 'what is it for?',
    scene: 'a student holding a tool and asking what it is used for',
  },
  where_to_put: {
    meaning_en: 'where to put it?',
    scene: 'a worker holding a box and looking for a place to put it',
  },
  is_it_possible: {
    meaning_en: 'is it possible?',
    scene: 'two colleagues discussing whether a repair is possible',
  },
  lets_go: {
    meaning_en: "let's go",
    scene: 'a team encouraging each other as a job is almost finished',
  },
  again: {
    meaning_en: 'again',
    scene: 'a student asking a teacher to say something again',
  },
  a_little: {
    meaning_en: 'a little',
    scene: 'a colleague asking someone to wait a little beside a door',
  },
  by_hand: {
    meaning_en: 'by hand',
    scene: 'a person writing notes by hand in a notebook',
  },
  didnt_understand: {
    meaning_en: "I didn't understand",
    scene: 'a confused student raising a hand in a classroom',
  },
  can_you_repeat: {
    meaning_en: 'can you repeat, please?',
    scene: 'a student politely asking a teacher to repeat',
  },
  slower: {
    meaning_en: 'slower, please',
    scene: 'a student gesturing for the teacher to speak more slowly',
  },
  what_does_it_mean: {
    meaning_en: 'what does it mean?',
    scene: 'a student pointing at a word in a book asking its meaning',
  },
  how_do_you_say: {
    meaning_en: 'how do you say … in Portuguese?',
    scene: 'a learner asking a teacher how to say something in Portuguese',
  },
  how_is_it_done: {
    meaning_en: 'how is it done?',
    scene: 'an apprentice watching a demonstration at a workbench',
  },
  write_on_board: {
    meaning_en: 'can you write on the board?',
    scene: 'a teacher writing on a blank classroom whiteboard',
  },
  can_i_ask: {
    meaning_en: 'can I ask a question?',
    scene: 'a student raising a hand to ask a question in class',
  },
  i_have_a_question: {
    meaning_en: 'I have a question',
    scene: 'a student approaching a teacher with a notebook open',
  },
  which_page: {
    meaning_en: 'which page?',
    scene: 'students looking for the right page in open textbooks',
  },
  like_this: {
    meaning_en: 'like this? / is it like this?',
    scene: 'an apprentice holding a part up asking if it is correct',
  },
  on_top_of: {
    meaning_en: 'on top of',
    scene: 'a phone resting on top of a wooden table',
  },
  under: {
    meaning_en: 'under',
    scene: 'a backpack sitting under a classroom chair',
  },
  inside: {
    meaning_en: 'inside',
    scene: 'hands opening a backpack to show keys inside',
  },
  outside: {
    meaning_en: 'outside',
    scene: 'a person waiting outside a building entrance',
  },
  next_to: {
    meaning_en: 'next to',
    scene: 'a house next to a school building on a quiet street',
  },
  between: {
    meaning_en: 'between',
    scene: 'a small shop front between a café and a bank',
  },
  in_front_of: {
    meaning_en: 'in front of',
    scene: 'a person waiting in front of a train station entrance',
  },
  behind: {
    meaning_en: 'behind',
    scene: 'a cable hanging behind a large machine',
  },
  in_the_middle: {
    meaning_en: 'in the middle',
    scene: 'hands cutting a board right in the middle with a saw',
  },
  right: {
    meaning_en: 'right / correct',
    scene: 'a supervisor nodding that the setup looks correct',
  },
  wrong: {
    meaning_en: 'wrong',
    scene: 'a teacher gently pointing out a mistake on a worksheet',
  },
  the_same: {
    meaning_en: 'the same',
    scene: 'two identical coffee cups side by side on a counter',
  },
  another: {
    meaning_en: 'another',
    scene: 'a customer asking for another coffee at a café counter',
  },
  dangerous: {
    meaning_en: 'dangerous',
    scene: 'a warning cone near exposed wires marked as dangerous',
  },
  safe: {
    meaning_en: 'safe',
    scene: 'a calm workshop corner with clear walkways looking safe',
  },
  same_as: {
    meaning_en: 'the same as / equal',
    scene: 'two matching tools held up side by side for comparison',
  },
  different: {
    meaning_en: 'different',
    scene: 'two clearly different screws compared on a workbench',
  },
  too_much: {
    meaning_en: 'too much',
    scene: 'steam rising from a pot that is far too hot on a stove',
  },
  enough: {
    meaning_en: 'enough',
    scene: 'a nearly empty paint tin that is not enough for the job',
  },
  each: {
    meaning_en: 'each',
    scene: 'hands handing out one glove pair to each worker',
  },
  half: {
    meaning_en: 'half',
    scene: 'a loaf cut in half on a kitchen board',
  },
  heavy: {
    meaning_en: 'heavy',
    scene: 'two people struggling to lift a very heavy wooden crate',
  },
  light_weight: {
    meaning_en: 'light (weight)',
    scene: 'a woman easily lifting a light backpack with one hand',
  },
  broken: {
    meaning_en: 'broken',
    scene: 'a cracked pane of glass on a workshop floor',
  },
  switched_on: {
    meaning_en: 'switched on',
    scene: 'an oven control dial clearly switched on in a kitchen',
  },
  switched_off: {
    meaning_en: 'switched off',
    scene: 'a phone lying face-down, clearly powered off on a desk',
  },
  tight: {
    meaning_en: 'tight',
    scene: 'a close-up of a well-tightened screw head in wood',
  },
  loose: {
    meaning_en: 'loose',
    scene: 'a loose dangling wire hanging from a machine panel',
  },
  full: {
    meaning_en: 'full',
    scene: 'a crowded bus with standing passengers, completely full',
  },
  empty: {
    meaning_en: 'empty',
    scene: 'an open empty refrigerator with bare shelves',
  },
  tool: {
    meaning_en: 'the tool',
    scene: 'a hand reaching for a tool on a cluttered workbench',
  },
  part: {
    meaning_en: 'the part / the piece',
    scene: 'a single missing machine part outline on an open tray',
  },
  machine: {
    meaning_en: 'the machine',
    scene: 'a coffee machine with a blank display that will not start',
  },
  button: {
    meaning_en: 'the button',
    scene: 'a finger hovering over a green button on a control panel',
  },
  light: {
    meaning_en: 'the light / electricity',
    scene: 'a dark room with a dead ceiling light and a flashlight',
  },
  socket: {
    meaning_en: 'the socket',
    scene: 'a person looking for a wall socket behind a desk',
  },
  plug: {
    meaning_en: 'the plug',
    scene: 'a hand pulling a plug out of a wall socket',
  },
  light_switch: {
    meaning_en: 'the light switch',
    scene: 'a light switch on the wall beside a door frame',
  },
  wire: {
    meaning_en: 'the wire',
    scene: 'a short thin wire coiled on a workbench',
  },
  cable: {
    meaning_en: 'the cable',
    scene: 'someone offering a phone charging cable to a colleague',
  },
  screw: {
    meaning_en: 'the screw',
    scene: 'a single missing screw hole on a wooden board',
  },
  key: {
    meaning_en: 'the key',
    scene: 'a person searching pockets for a lost house key',
  },
  ladder: {
    meaning_en: 'the ladder',
    scene: 'one worker holding a ladder steady for another',
  },
  gloves: {
    meaning_en: 'the gloves',
    scene: 'a pair of work gloves left on a bench, someone searching',
  },
  box: {
    meaning_en: 'the box',
    scene: 'a person packing tools into an open cardboard box',
  },
  materials: {
    meaning_en: 'the materials / gear',
    scene: 'materials neatly laid out and ready on a worktable',
  },
  safety: {
    meaning_en: 'safety',
    scene: 'a safety poster and helmets on a workshop wall',
  },
  problem: {
    meaning_en: 'the problem',
    scene: 'two colleagues frowning at a machine that will not start',
  },
  mistake: {
    meaning_en: 'the mistake / the error',
    scene: 'a red mark highlighting an error on a worksheet',
  },
  step: {
    meaning_en: 'the step',
    scene: 'instruction steps sketched on a blank pad on a bench',
  },
  measurement: {
    meaning_en: 'the measurement / the size',
    scene: 'a tape measure stretched across a wooden table',
  },
  side: {
    meaning_en: 'the side',
    scene: 'a person gesturing to the other side of a large table',
  },
  section: {
    meaning_en: 'the part / section',
    scene: 'a student stuck on a difficult section of a workbook',
  },
  example: {
    meaning_en: 'the example',
    scene: 'a teacher giving an example at the whiteboard',
  },
  notebook: {
    meaning_en: 'the notebook',
    scene: 'a forgotten notebook left on an empty classroom desk',
  },
  sheet_of_paper: {
    meaning_en: 'the sheet of paper',
    scene: 'a hand offering a blank sheet of paper across a desk',
  },
};

const data = JSON.parse(readFileSync(path, 'utf8'));

data.deck.note =
  'v3 (2026-12-13): each card is a sentence. Every item has 2 sentences with the target highlighted; the card rotates between them, SRS stays on the item. Verb sentences use eu / nós forms (presente or perfeito); verbs carry eu + nós conjugations only. Images are language-neutral scene.<concept_en> keys: authored English scene on the first sentence (buildLevelsImageSpec); both sentences share one picture. Admin generate lives on levels-images (server batch scope «work»). priority / target / survival unchanged.';
data.deck.version = 3;
data.deck.image = {
  style:
    'Hand-drawn ink line with soft watercolour washes on warm cream paper, editorial illustration, natural people of different ages, one clear action that shows the sentence, everyday workshop classroom and street places, no text, no letters, no logos, 1:1.',
  palettes: [
    'teal and coral',
    'mustard and sky blue',
    'sage green and terracotta',
    'plum and peach',
    'navy and warm yellow',
  ],
};

const missing = [];
for (const item of data.items) {
  const c = item.concept_en;
  const m = META[c];
  if (!m) {
    missing.push(c);
    continue;
  }
  item.meaning = { en: m.meaning_en };
  const s0 = item.sentences?.[0];
  const s1 = item.sentences?.[1];
  if (s0) {
    s0.image = { scene: m.scene };
  }
  if (s1 && (s1.image === true || s1.image === 'after_stage_2')) {
    s1.image = 'after_stage_2';
  }
}

if (missing.length) {
  console.error('Missing META for:', missing.join(', '));
  process.exit(1);
}

writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
console.log(`Patched ${data.items.length} items → ${path}`);

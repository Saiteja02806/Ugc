---
name: ugc-camera-hand-prompt
description: >-
  Write and audit selfie camera moves, the person's own body movement, hand
  gestures, and eye movement as one UGCPilot Hook prompt procedure. Use when
  a prompt must explain a phone moving toward or away from the body, a tilt,
  what leaves or enters the frame, the person sitting up, leaning, or turning,
  a hand between the face and the phone, or where the eyes look and how the
  lids change.
---

# Camera, body, hands, and eyes

Use this with `ugc-frame-analysis` and `ugc-video-prompt`. Inspect the frames
before writing. A prompt audit is not a generated-video pass.

This is one procedure. A beat that changes the phone, the person's body, the
hand, and the eyes gets four sentences, in that order. Do not merge them into
one line, and do not shorten one sentence to make room for another. If the
body does not change, leave that sentence out.

When no starting frame was supplied, do not grade the opening crop or identity.
Grade the motion after the opening: phone distance, hand path, hand depth, and
the eye path.

## Measure these before writing

Phone:

- Direction: closer, farther, tipped up, or held at one distance.
- The visible end: the face larger or smaller, and what leaves or enters (shoulders, laptop, ceiling, curtain).
- The phone stays out of frame unless the frames show it.
- Onset, hold, and release. One approach. No shake unless the frames show a shake separate from the approach.

Body, separate from the phone:

- Whether she stays seated, or she sits up, leans forward, leans back, or turns.
- The direction, and the posture she stops in: upright, chest over the knees, shoulders against the chair, chest facing screen-left.
- A head turn that brings the shoulders around belongs here. A reach belongs to the hand. The eyes stay in the eye sentence.

Hand:

- Which hand, by screen side. Which fingers touch, and where.
- Depth order: face, fingertips, palm, phone.
- Coverage at the peak and at the end: lower third, lower half, most of the mouth, or fingertips only. Whether the eyes stay clear of the hand. Whether the smile is hidden or shows beside the fingers.

Eyes:

- Where they land: on the lens, screen-left, screen-right, down, or up.
- Whether they hold, and whether they return.
- One lid shape: wide, narrowed, one blink, or a squint.
- Whether the head turns. Eyes and head are separate.
- One glance or one lid change. Not a chain of small darts.

## End size, not a travel percentage

Describe the finished picture. A video model is not given a number to calculate.

Send these:

- Phone: "until the face fills about half the frame." Use "about half" only when the frames show that size.
- Hand on the face: "the curled fingers cover the mouth." Use "the palm covers the lower half of the face" only when the frames show that coverage.
- Open palm shown to the camera: "the palm turns toward the lens." Use this only when the frames show the palm, as in a wave.
- Eyes: "settle on a point screen-right."

Never send these. They are not instructions:

- "The eyes move 30% left."
- "Move the hands 40% closer."
- "50% closer," or any precise figure such as 42%.
- "Turn the palm toward the lens until the palm fills the lower half of the picture," when the hand is touching the face. That sentence makes a wave. The Hook 109 retest `Person_holding_hand_near_face_09f2c609.mp4` followed it: a flat open palm faced the lens.

"Half" is how much of the picture the face or the palm occupies at the end.
It is not how far the phone or the hand traveled. A size word without the
phone direction, the contact, or the landing place is ignored.

## Camera sentence

Name the recording phone, the direction, and the visible end. "Half"
belongs to the picture, not to the distance the phone travels. A clip with one
approach gets one phone sentence. A clip whose frames push away, tip up, and
come back gets one sentence for each move, each with its own visible end.

The phone stays out of frame. The unseen hand brings it closer until the face
fills about half the frame and the shoulders leave. One continuous shot. Do
not use a smooth digital zoom.

A smaller change says what the frames actually do: the face grows, the laptop
leaves, the ceiling enters. Pushing the phone away makes the face smaller.
Tipping it up drops the face and opens the ceiling. Do not call a physical
approach a zoom.

## Body sentence

This is her movement, not the phone's. The public guides split the two
channels: Runway Gen-4.5 treats the subject and the camera as independent,
and a "push-in" can come back as a lean. Veo treats a dolly as the camera
moving while the scene stays still. Kling and Seedance want a plain physical
action, with slowly or slightly, not a percent. None of those pages was
generation-tested here.

Name her, the direction, and the posture she stops in.

She sits up and stops upright, with her shoulders square to the lens.

She leans forward toward the lens and stops with her chest over her knees.

She stays seated.

"Comes closer" does not belong on her sentence. That phrase is how a phone
move gets read as a lean, and how a lean gets read as a phone move. The phone
sentence keeps the unseen hand and the recording phone. Her sentence does not
say zoom, dolly, or push-in.

If the phone moves and she stays seated, add "She stays seated." If she moves
and the phone stays, say "The recording phone stays at one distance. The face
stays the same size."

One body change on a beat. Sitting up and then leaning are two sentences. Do
not write momentum, energy, dynamic, natural movement, a percent, or "the user
moves." Slowly or slightly may sit on a sentence that already has a direction
and a stop.

## Hand sentence

Name the screen side, where the hand touches, which surface the camera sees, and what that hand covers on the face.

A hand over the mouth:

The screen-left hand rises and lays the curled fingers across the mouth. The palm stays against the mouth. The camera sees the back of that hand. The fingertips rest on the lips. The eyes stay clear of the hand, and part of the smile shows between the fingers. Hold that.

A hand that later loosens:

The same fingers ease to the side of the nose and the upper lip. The palm stays against the face. Part of the smile shows beside the fingers.

An open palm is a different gesture. Use it only when the frames show the palm facing the camera. "Toward the lens" and "fills the picture" pull a mouth cover off the face and hold it up as a wave. The phone move stays in its own sentence. Leave the hand size off that sentence.

"Clear of the hand" means the hand does not cover the eyes. The gaze and the lids belong in the eye sentence. The other hand stays on the phone, out of frame, unless the frames show it.

## Eye sentence

Name where the eyes finish, whether they come back, and one lid change. Do not
use a pupil percentage or an emotion word alone.

The eyes leave the lens and settle on a point screen-right. They hold, then
return to the lens. The lids stay as they were. The head stays still.

A lid change that stays on the lens:

The eyes stay on the lens. The upper lids drop and the gaze lowers, then they
hold. The head stays still.

Swap in screen-left, down, or up. Add one blink only when the frames blink on
that beat. If the lids do not change, say they stay. Do not write "natural eye
movement," "looks around," "surprised," or "amused" as a substitute for the
place and the lid.

## One moment, separate sentences

Put each change on the beat where the frames show it. Order: phone, body,
hand, eyes. Leave out a sentence when that part does not change. The Hook 108
ending changes the phone, the hand, and the eyes. She does not sit up or lean,
so there is no body sentence. Write it as three sentences:

The unseen hand brings the recording phone nearer, so the face grows. The
phone stays out of frame. Do not use a smooth digital zoom.

The same hand stays across the mouth. The camera sees the back of that hand.

The eyes stay on the lens. The upper lids stay down and the gaze stays
lowered. The head stays still.

A glance that happens earlier stays on that earlier beat. Do not paste it onto
the phone-return sentence. If a beat changes only one of the three, write only
that one, at the same detail.

## Instincts confirmed on Hooks 108 and 109

These are the changes that made the decent clips. Use them on every later hand prompt.

The surface the camera sees is the change that fixed the hand. Hook 109 `Person_performing_camera_movemen…_163f06d5.mp4` and Hook 108 `Person_recording_self_video_reac…_35adbdb5.mp4` both show the back of the hand lying across the mouth. Hook 108 also starts with the side of the screen-left hand on the temple, fingers pointing up, and that same hand slides down. Earlier lines that only named fingers stayed at the fingertips. "Turn the palm toward the lens until it fills the picture" turned the hand into a wave.

Say four things, in this order: screen side, where it touches, which surface the camera sees, and what it covers on the face. Then hold that contact. "The palm stays against the mouth. The camera sees the back of that hand." A later loosen says where the fingers finish, as Hook 109 does at the side of the nose.

Each phone change gets its own sentence and names the finished picture. Hook 109 grows the face until the shoulders leave. Hook 108 gets smaller as the shoulders enter, opens the ceiling, then grows the face again. Leave the hand size off the phone sentence. The phone stays out of frame.

Eyes are a place and a lid that stays. Hook 108 drops the upper lids and keeps the gaze lowered through the ending. Hook 109 keeps the eyes open, looks screen-right, and returns. A lid word with no landing place becomes a blink. An emotion word does not replace either one. Wide eyes and a parted mouth are the words. Do not write "wow," "surprised," or "shock" in their place.

## Opening pose, then the video

Grade the first frame as the still. Hair, a sparkle, a sticker, the crop, and which way she faces are still faults when they are already in that frame. The video keeps them. Do not rewrite the video prompt to remove a mark the still already has.

A phone-closer sentence needs a pose that can hold the phone. Her chest faces the lens, and both shoulders are in the frame when the finished picture is "the shoulders leave." A hard side profile cannot hold that phone. The model turns her toward the lens and leaves the shoulders in. `Woman_covers_mouth_with_hand_8718590b.mp4` did that from a profile still, and the same hand sentence showed the palm.

`Woman_reacting_to_camera_recording_68783315.mp4` used the same phone, hand, and eye sentences from a still that already faced the lens, with both shoulders in and the hands below the frame. The face grew, the shoulders left, she stayed seated and facing the lens, and the screen-right hand showed its back across the mouth. The eyes stayed wide and settled slightly screen-left. The sparkle in that clip was already in the still.

When the frames show the turn and the phone move together, keep both, in separate sentences. Grade the phone sentence from a still that already faces the lens, or from the frames after her chest is square. A weak push-in from a profile still is the still. If the still already faces the lens, leave the turn out of the video prompt.

Name the surface on the rise as well as on the hold. "The screen-right hand rises toward the mouth already turned, so the palm meets the mouth and the camera sees the back of that hand."

## How to check the next hook

Sample the source every 0.25s. On each beat, write only the channels that change, in order: phone, body, hand, eyes. Compare that with the live plan. Change a line only when the frames show a miss.

Leave a mouth cover as the back of the hand. Leave knuckles as knuckles. Leave fingertips on the lips as fingertips. Do not paste one hook's sentence onto a different gesture.

A phone move names the unseen hand, the recording phone, the direction, and the finished picture. If she stays seated while it happens, say she stays seated. A turn names the direction and the posture she stops in. Eyes name a place and one lid. A fault that is already in frame 1 stays with the still.

## Provider wording

Write the plan fields. The compiler adds the clock. In the plan text, do not
use `source`, `reference`, `original`, or a duration such as "two seconds".
Do not describe a caption. Remove repeated instructions.

## Check before accepting the prompt

- A beat that changes more than one of phone, body, hand, and eyes uses a separate sentence for each, in that order.
- A body change names her, the direction, and the posture she stops in. It does not say momentum, a percent, or that she comes closer. If she stays seated during a phone move, the prompt says she stays seated.
- A distance change names toward or away, and names the visible end. The prompt says "until the face fills about half the frame." It never says "Move the hands 40% closer" or "The eyes move 30% left."
- A hand on the face names screen side, contact, the surface the camera sees, and what it covers on the face. A mouth cover says the palm stays against the mouth. It does not say the palm turns toward the lens or fills the picture.
- An eye change names the landing place, the return if there is one, and one lid shape. It does not name a pupil percent or an emotion word.
- A phone-closer sentence is graded from a pose whose chest faces the lens. A turn that happens with the phone move stays in its own sentence on that same beat.
- A mouth-cover rise names the back of the hand, and the hold repeats it.
- A mark that is already in the first frame is the still. The video prompt is graded on what changes after that frame.
- The ending coverage and the ending eyes match the final frames, not the middle.
- No "zoom" unless the frames show a focal-length change with the camera still.

## Example

The Hook 109 hand-depth failure, the phone end-size wording, and the Hook 108
eye path, including the three-sentence ending, are in
[examples.md](examples.md).

## Required ending-frame expression and movement check

Apply this to every Hook and Talking Head prompt, including prompts that were reviewed before. Treat the supplied starting image as the opening; independently inspect how the performance finishes.

1. Decode and inspect the actual final frame, then every native frame across the last meaningful expression or action transition. Use presentation timestamps and include the last frame's display hold. Do not infer the ending from a midpoint thumbnail or an interval sample.
2. Compare the expression's peak with the last visible pose. Record whether a smile, grimace, open jaw, raised brow or squint grows, softens, disappears or holds. Describe visible mouth corners, parted/closed lips, teeth, brow tension, gaze destination and one lid shape. An emotion label alone is insufficient. A brief smile earlier in the clip must not become a held smile at the end without evidence.
3. Record remaining phone movement and final face size/crop; body/head direction and stopping posture; hand/prop contact, screen side and visible hand surface; eye destination, return and lid state. Distinguish a stationary hold from continued movement. Write moving channels in phone, body, hand, eyes order, and leave unchanged channels out unless needed to preserve contact or gaze.
4. Write the last transition explicitly, then the actual final state. Make the ending beat, endingState and any extra generated-time hold agree. Hold the completed final expression, not the earlier peak. Do not silently remove a cutaway or dark tail; review it and obtain the required source-edit decision.
5. Verify the final assembled prompt for both Recreate paths, including source-clock versus retimed animation wording. Prove the corrected final action survives lookup, validation and compilation. Keep generated-image/video quality separate from prompt acceptance.

Hook 53 example: a brief tooth-showing smile softens; the corners relax, lips stay slightly parted, brows remain drawn together and eyes stay slightly narrowed toward the lens, with the index finger beside the lower lip. The ending is a questioning expression with a faint remaining smile, not an instruction to strengthen or sustain the peak smile.

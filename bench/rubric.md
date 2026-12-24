# Judge rubric (written before any scene was judged; do not edit afterwards)

You are shown one image: 12 frames from a short 3D animation, evenly spaced in time from the first
moment to the last, read left to right, then top to bottom. The animation was made for this request:

"{REQUEST}"

Judge only what the frames show. Answer four questions with true or false:

- event: does every event the request asks for visibly happen?
- visible: is the main object of the request in the picture and recognisable in all 12 frames?
  If the request itself has it hidden at first (behind a curtain, a rock, inside a box), count only
  the frames after it has appeared.
- camera: is the camera instruction of the request followed?
- looks_right: does it look right: no obviously broken geometry, objects floating or sinking into
  each other, unreadable darkness, or framing that a viewer would call a mistake?

Then give score, a whole number from 0 to 10, for how well the animation delivers the request:
0 nothing usable, 3 major failure (the event or the main object is missing), 5 recognisable but with
a clear mistake, 7 delivers the request with minor flaws, 9 delivers it cleanly, 10 nothing to improve.
Simple shapes are fine; do not reward or punish art style.

Do not use any other tools than looking at the image. Reply with one line of JSON and nothing else:
{"event":true,"visible":true,"camera":true,"looks_right":true,"score":7,"note":"one short sentence"}

// "How to play", shown from the board and from the pause menu.

import { KIND_NAME, TRAINS } from "../sim/rules";
import { PASSENGER_KINDS, TRAIN_TYPES } from "../sim/types";
import { kindIcon } from "./dom";

export function helpHtml(): string {
  return `<div class="help"><h2>How to play</h2>
  <p>Stations open across the country. Connect them with lines, put trains on the lines, and carry travellers to the kind of place they want before they lose patience.</p>
  <h4>Places</h4>
  <div class="legend">${[...PASSENGER_KINDS, "cargo" as const].map((k) => `<div>${kindIcon(k, 18)} ${KIND_NAME[k]}</div>`).join("")}</div>
  <p>A traveller shows the shape of the place they want and gets off at the nearest one. A double outline marks a <b>hub</b>.</p>
  <h4>Building</h4>
  <ul>
    <li><b>Drag</b> from station to station to draw a line. Pull the bar at a line's end to extend it, or drag the middle of a line on to a station.</li>
    <li>Or <b>tap</b>: tap a line's dot at the bottom, then tap stations one after another.</li>
    <li>Tap a line to add trains and wagons, or to improve the track under it.</li>
    <li>Moving lines and trains is always free. Pause and build in peace: while paused, the last steps can be undone.</li>
  </ul>
  <h4>Bottlenecks</h4>
  <ul>
    <li><b>Single track</b>: trains going opposite ways take turns. A second track fixes it.</li>
    <li><b>Shared track</b>: lines may use the same track, but they share its room.</li>
    <li><b>Crossings</b>: where tracks cross, one train waits. A flyover fixes it.</li>
    <li><b>Mountains</b>: steep track carries railcars only, unless you build a tunnel. <b>Water</b> needs a bridge.</li>
    <li><b>Fjords</b> (Norway) are crossed by ferry: cheap, but trains cross slowly until you build a bridge.</li>
    <li><b>Volcanoes</b> (Java) can't be tunnelled: go round them, or run railcars over them.</li>
  </ul>
  <h4>Trains</h4>
  <ul>${TRAIN_TYPES.map((t) => `<li><b>${TRAINS[t].name}</b>: ${TRAINS[t].about}</li>`).join("")}</ul>
  <h4>Satisfaction and score</h4>
  <p>Travellers who wait too long on a platform are late and pull satisfaction down. Punctual arrivals push it up. If it stays at zero, the round ends. Your score is the number of travellers carried times the share that were on time.</p>
  <h4>Days and seasons</h4>
  <p>Every day has a morning and an evening rush. Each evening you pick one of three gifts. The season changes every three days: summer fills the resorts, winter the peaks.</p>
  <h4>Networks</h4>
  <p>On Toki you can publish a network at the end of a round or from free build, and open other players' networks from the board to look at them and build on your own copy.</p>
  <h4>Keys</h4>
  <p>Space pauses, 1 2 3 set the speed, Z undoes, F shows the whole network. Scroll or pinch to zoom.</p></div>`;
}

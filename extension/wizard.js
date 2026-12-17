"use strict";

const steps = [
  {title:"Practice hosting a meeting", detail:"Follow a short walkthrough using a fictional meeting. Nothing goes live.",
    tasks:["Set up OBS Studio if you haven't used it before.","Make and play back a short local recording.","Rehearse the handoff to your meeting producer."], next:"Begin rehearsal"},
  {title:"Open OBS Studio", detail:"OBS is a separate app. This extension cannot open it or control it for you.",
    tasks:["Already installed? Launch OBS from your Applications or Start menu.","On first launch, choose Tools → Auto-Configuration Wizard if it doesn't open.","For this practice, choose the recording option; you don't need a streaming service or key."], handoff:true, next:"OBS setup explained"},
  {title:"Make a 20-second practice recording", detail:"Record in OBS, not in this extension. Use a dummy slide with no confidential information.",
    tasks:["Under Sources, add Window Capture and choose the dummy slide window.","Check that your voice moves the green meter under Audio Mixer.","Click Start Recording, read your greeting, then click Stop Recording. Do not click Start Streaming."], next:"Review the recording"},
  {title:"Check what viewers would see", detail:"In OBS, choose File → Show Recordings, then play the practice file back on your computer.",
    tasks:["Can you read the slide? Can you hear your voice clearly?","If not, adjust and repeat the recording.","Keep the practice file local. Nothing is uploaded by this wizard."], next:"Review real meeting handoff"},
  {title:"You're ready to rehearse with a producer", detail:"For the real meeting, your producer provides and verifies the approved public viewing link. This wizard never starts a broadcast.",
    tasks:["Confirm the start time and public link with your producer.","Arrange a private run-through using their approved provider. Keep any stream key in OBS, not in this extension.","After the event, give your producer the approved replay link to publish."], next:"Start over"},
];
let index = 0;
const get = id => document.getElementById(id);
const show = () => {
  const step = steps[index];
  get("step").textContent = `Step ${index + 1} of ${steps.length}`;
  get("heading").textContent = step.title;
  get("detail").textContent = step.detail;
  get("tasks").replaceChildren(...step.tasks.map(text => {
    const li = document.createElement("li");
    li.textContent = text;
    return li;
  }));
  get("handoff").hidden = !step.handoff;
  get("back").disabled = index === 0;
  get("next").textContent = step.next;
};
get("next").addEventListener("click", () => { index = (index + 1) % steps.length; show(); get("heading").focus(); });
get("back").addEventListener("click", () => { if (index > 0) index--; show(); get("heading").focus(); });
show();

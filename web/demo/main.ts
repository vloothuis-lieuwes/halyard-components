import { HalyardClient } from "@sourcehaven/halyard";
import { createApp, defineComponent, h } from "vue";
import { caps, HalyardApp } from "../src/index";
import "../src/style.css";

const BASE = "/halyard";

/** Asks the demo server to change a random ticket as another user would. */
async function chaos(): Promise<void> {
  await fetch(`${BASE}/chaos`, { method: "POST" });
}

const Demo = defineComponent({
  name: "HalyardDemo",
  setup() {
    const client = new HalyardClient({ base: new URL(BASE, location.href).href, caps: caps() });
    return () => [
      h(HalyardApp, { client }),
      h("button", { type: "button", class: "hy-act demo-chaos", title: "Change a random ticket as another user", onClick: chaos }, "Chaos"),
    ];
  },
});

createApp(Demo).mount("#app");

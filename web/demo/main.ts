/*
 * The full client against the Go demo server. The dev server proxies
 * `/halyard/*` to VITE_HALYARD_URL (default http://localhost:7710), so the
 * browser makes same-origin requests.
 */
import { Renderers } from "@sourcehaven/halyard/lit";
import "@sourcehaven/halyard/lit/app";
import { html } from "lit";
import { registerComponents } from "../src/index";
import "../src/style.css";
import "../src/theme";

// VITE_HALYARD_THEME=atlas draws the demo in the Atlas theme.
if (import.meta.env.VITE_HALYARD_THEME === "atlas") document.documentElement.classList.add("hy-atlas");

// The inspection toolbar, in development only.
if (import.meta.env.DEV) void import("@sourcehaven/halyard/lit/inspect");

const app = document.querySelector("halyard-app")!;
app.routing = "hash";
app.renderers = registerComponents(new Renderers());
app.footer = () => html`<hyc-theme-switch></hyc-theme-switch>`;
app.server = "/halyard";

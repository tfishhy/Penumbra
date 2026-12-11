import type { Quality } from "penumbra-light";
import { Depth, DepthProvider, useScene } from "penumbra-light/vue";
import { createApp, defineComponent, h, ref, watch } from "vue";

// The Vue bindings in a real browser (e2e: vue.spec.ts). Written with `h`,
// like the bindings themselves: no SFC compiler in the dev app either.

const Status = defineComponent({
  setup() {
    // biome-ignore lint/correctness/useHookAtTopLevel: a Vue composable, called in setup()
    const scene = useScene();
    const mode = ref("starting");
    watch(
      scene,
      (s) => {
        if (!s) return;
        (window as unknown as { penumbra: typeof s }).penumbra = s;
        void s.ready.then((m) => {
          mode.value = m;
        });
      },
      { immediate: true },
    );
    return () =>
      h(
        "output",
        { id: "status", "data-state": mode.value === "starting" ? undefined : "ready" },
        mode.value,
      );
  },
});

const params = new URLSearchParams(location.search);
// ?transition=ms: <DepthProvider :transition> eases night and lights.
const transition = Number(params.get("transition") ?? 0);
// ?quality=: the e2e helpers pin "medium" so pixels don't shift mid-test.
const quality = (params.get("quality") ?? "auto") as Quality;

const App = defineComponent({
  setup() {
    const lit = ref(true);
    const z = ref(8);
    const theme = ref<"light" | "dark">("light");
    const night = ref(0);
    const page = () =>
      h("main", { class: "grid" }, [
        h(Depth, { z: z.value, class: "card", id: "card" }, () => [
          h("h2", "Vue card"),
          h("p", `z = ${z.value}`),
        ]),
        h(
          Depth,
          {
            as: "button",
            z: 4,
            hover: 10,
            press: 1,
            material: "gloss",
            type: "button",
            id: "raise",
            onClick: () => {
              z.value = z.value === 8 ? 24 : 8;
            },
          },
          () => "Toggle height",
        ),
      ]);
    const button = (id: string, label: string, onClick: () => void) =>
      h("button", { type: "button", id, onClick }, label);
    return () =>
      h("div", [
        h("p", [
          button("toggle", lit.value ? "Unmount provider" : "Mount provider", () => {
            lit.value = !lit.value;
          }),
          " ",
          button("theme", `Theme: ${theme.value}`, () => {
            theme.value = theme.value === "light" ? "dark" : "light";
          }),
          " ",
          button("night", night.value ? "Day" : "Night", () => {
            night.value = night.value === 0 ? 1 : 0;
          }),
        ]),
        lit.value
          ? h(
              DepthProvider,
              {
                theme: theme.value,
                night: night.value,
                quality,
                transition,
                // A new object on every render, equal in value: the provider
                // compares by value, so this re-sends nothing.
                light: { angle: 135 },
              },
              () => [h(Status), page()],
            )
          : page(),
      ]);
  },
});

createApp(App).mount("#app");

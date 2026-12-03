<script setup lang="ts">
import type { Problem } from "@sourcehaven/halyard";

/** Lists problems (core section 8). `kind` styles them as refusals or warnings. */
const props = withDefaults(defineProps<{ problems: Problem[]; kind?: "refused" | "warning"; titles?: (id: string) => string }>(), {
  kind: "refused",
  titles: undefined,
});
const subjectOf = (p: Problem): string => (p.subject ? (props.titles?.(p.subject) ?? p.subject) : "");
const fieldOf = (p: Problem): string => (p.path?.startsWith("/fields/") ? p.path.slice(8) : "");
</script>

<template>
  <ul
    v-if="props.problems.length"
    :class="['hy-problems', `hy-problems--${props.kind}`]"
    :role="props.kind === 'refused' ? 'alert' : 'status'"
  >
    <li v-for="(p, i) in props.problems" :key="i" :data-code="p.code">
      <code class="hy-problem-code">{{ p.code }}</code>
      <span v-if="subjectOf(p)" class="hy-problem-subject">{{ subjectOf(p) }}<template v-if="fieldOf(p)"> · {{ fieldOf(p) }}</template></span>
      <span class="hy-problem-detail">{{ p.detail }}</span>
    </li>
  </ul>
</template>

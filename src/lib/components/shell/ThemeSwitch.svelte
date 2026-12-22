<script lang="ts">
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import Monitor from '@lucide/svelte/icons/monitor';
	import IconButton from '#lib/ui/IconButton.svelte';
	import { prefs, type Theme } from '#lib/prefs.svelte.ts';

	let { class: className = '' }: { class?: string } = $props();

	/** Cycles system → light → dark. */
	const next: Record<Theme, Theme> = { system: 'light', light: 'dark', dark: 'system' };
	const labels: Record<Theme, string> = {
		system: 'Theme: follows your system',
		light: 'Theme: light',
		dark: 'Theme: dark'
	};

	function cycle() {
		prefs.theme = next[prefs.theme];
		prefs.save();
	}
</script>

<IconButton
	label="{labels[prefs.theme]} (click to change)"
	class="hover:bg-surface-2 {className}"
	onclick={cycle}
>
	{#if prefs.theme === 'light'}
		<Sun class="size-4" />
	{:else if prefs.theme === 'dark'}
		<Moon class="size-4" />
	{:else}
		<Monitor class="size-4" />
	{/if}
</IconButton>

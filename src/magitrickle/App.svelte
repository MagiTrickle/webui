<script lang="ts">
  import "../shared/app.css";

  import { onMount } from "svelte";

  import Toast from "../shared/components/feedback/Toast.svelte";
  import { authState, token } from "../shared/data/auth.svelte";
  import { fetchInterfaces } from "../shared/data/interfaces.svelte";
  import TooltipLayer from "../shared/lib/tooltip/TooltipLayer.svelte";
  import AuthPage from "./components/AuthPage.svelte";
  import AppLayout from "./components/layout/AppLayout.svelte";

  import { fetcher } from "../shared/utils/fetcher";

  onMount(async () => {
    try {
      const { enabled } = await fetcher.get<{ enabled: boolean }>("/auth");
      authState.enabled = enabled;
    } catch (e) {
      console.error("Failed to check auth status", e);
    } finally {
      authState.checked = true;
    }
  });

  $effect(() => {
    if (token.current || (authState.checked && !authState.enabled)) {
      fetchInterfaces();
    }
  });
</script>

{#if !authState.checked}
  <!-- loading... -->
{:else if authState.enabled && !token.current}
  <AuthPage />
{:else}
  <AppLayout />
{/if}

<Toast />
<TooltipLayer />

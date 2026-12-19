<script lang="ts">
  import InfoDialog from "../../shared/components/InfoDialog.svelte";
  import LoginForm from "../../shared/components/LoginForm.svelte";
  import Button from "../../shared/components/ui/Button.svelte";
  import { t } from "../../shared/data/locale.svelte";
  import AuroraScene from "./AuroraScene.svelte";
  import AuthLogo from "./AuthLogo.svelte";

  import { Info } from "../../shared/components/ui/icons";

  let scene: HTMLDivElement | undefined = $state();
  let logoAnchor: HTMLDivElement | undefined = $state();
  let sceneReady = $state(false);

  let infoIsOpen = $state(false);
</script>

<div class="auth-page" bind:this={scene}>
  <AuroraScene root={scene} anchor={logoAnchor} bind:ready={sceneReady} />
  <div class="left-panel">
    <AuthLogo bind:anchor={logoAnchor} illuminated={sceneReady} />
    <div class="card">
      <LoginForm />
    </div>
  </div>

  <div class="info-btn">
    <Button small title={t("About")} aria-label={t("About")} onclick={() => (infoIsOpen = true)}>
      <Info size={24} />
    </Button>
  </div>
</div>

<InfoDialog bind:open={infoIsOpen} />

<style>
  .auth-page {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
    min-height: 100svh;
    width: 100%;
    box-sizing: border-box;
    overflow: hidden;
    background:
      radial-gradient(ellipse at 50% 30%, #0b2544 0%, transparent 48%),
      radial-gradient(ellipse at 75% 65%, #07324555, transparent 45%), #030914;
  }

  .left-panel {
    width: min(100%, 560px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 3.5rem 1.5rem 4.5rem;
    box-sizing: border-box;
    position: relative;
    z-index: 2;
  }

  .info-btn {
    position: fixed;
    bottom: 20px;
    right: 20px;
    z-index: 3;
  }

  .card {
    --login-label: #b5c6db;
    position: relative;
    z-index: 1;
    background: linear-gradient(125deg, #a4cafa0d, #547ba905 48%, #82c7eb09), #0a142775;
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);
    padding: 2rem;
    box-sizing: border-box;
    border-radius: 1.3rem;
    border: 1px solid #b5d7f521;
    width: 100%;
    max-width: 480px;
    box-shadow:
      0 28px 70px #00000040,
      inset 0 1px 0 #dcf5ff0d,
      0 -12px 70px #167fff0a;
    display: flex;
    flex-direction: column;
    margin: 0.5rem;
  }

  @media (max-width: 700px) {
    .auth-page {
      align-items: center;
      justify-content: center;
    }

    .left-panel {
      padding: 4.5rem 1.25rem 3rem;
      z-index: 2;
      width: 100%;
    }

    .info-btn {
      top: 1rem;
      right: 1rem;
      bottom: auto;
      pointer-events: auto;
    }

    .card {
      padding: 1.4rem 1.2rem 1.4rem;
      border-radius: 1.1rem;
    }
  }
</style>

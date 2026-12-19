<script lang="ts">
  import InfoDialog from "../../shared/components/InfoDialog.svelte";
  import LoginForm from "../../shared/components/LoginForm.svelte";
  import { t } from "../../shared/data/locale.svelte";

  import { Info } from "../../shared/components/ui/icons";
  import logoUrl from "../assets/logo.svg";

  let infoIsOpen = $state(false);
</script>

<div class="auth-page">
  <div class="left-panel">
    <div class="logo-wrapper">
      <div class="logo-sticker">
        <img src={logoUrl} alt="" class="logo-background" draggable="false" />
      </div>
    </div>
    <div class="card">
      <LoginForm />
    </div>
  </div>

  <button
    type="button"
    class="info-btn"
    title={t("Info")}
    aria-label={t("Info")}
    onclick={() => (infoIsOpen = true)}
  >
    <Info size={24} />
  </button>
</div>

<InfoDialog bind:open={infoIsOpen} />

<style>
  .auth-page {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100dvh;
    width: 100%;
    box-sizing: border-box;
    overflow: hidden;
    background: linear-gradient(155deg, #10131d 0%, #111827 52%, #0f1420 100%);
  }

  .auth-page::before {
    content: "";
    position: absolute;
    inset: -22%;
    pointer-events: none;
    z-index: 0;
    background:
      radial-gradient(
        78rem 52rem at 8% 20%,
        rgba(66, 189, 249, 0.08) 0%,
        rgba(66, 189, 249, 0.03) 38%,
        transparent 74%
      ),
      radial-gradient(
        72rem 56rem at 92% 82%,
        rgba(85, 158, 255, 0.07) 0%,
        rgba(85, 158, 255, 0.025) 40%,
        transparent 76%
      ),
      radial-gradient(54rem 40rem at 52% 58%, rgba(11, 17, 30, 0.42) 0%, transparent 72%);
    filter: blur(16px);
    opacity: 0.72;
  }

  .auth-page::after {
    content: "";
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 0;
    background: radial-gradient(110% 95% at 50% 50%, transparent 58%, rgba(6, 9, 16, 0.28) 100%);
  }

  .left-panel {
    width: min(100%, 560px);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    padding: 2rem 1rem;
    position: relative;
    z-index: 2;
  }

  .info-btn {
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: var(--bg-light);
    border: 1px solid var(--bg-light-extra);
    color: var(--text-2);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 15px;
    cursor: pointer;
    z-index: 3;
    pointer-events: auto;
    box-shadow: 0 0 10px 2px var(--bg-dark-extra);
    outline: none;
    -webkit-tap-highlight-color: transparent;
  }

  .info-btn:hover {
    background: var(--bg-light-extra);
  }

  .info-btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    box-shadow: 0 0 10px 2px var(--bg-dark-extra);
  }

  .logo-wrapper {
    width: 128px;
    display: flex;
    justify-content: center;
    align-items: center;
    margin: 0 auto 1.25rem;
  }

  .logo-sticker {
    width: 100%;
    height: 100%;
    pointer-events: none;
  }

  .logo-background {
    width: 100%;
    height: auto;
    display: block;
    opacity: 1;
    filter: none;
    user-select: none;
    -webkit-user-drag: none;
  }

  .card {
    position: relative;
    z-index: 1;
    background-color: var(--bg-light);
    backdrop-filter: blur(8px);
    padding: 1.8rem 2rem 2rem;
    border-radius: 1rem;
    border: 1px solid var(--bg-light-extra);
    width: 100%;
    max-width: 420px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.3);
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
      padding: 1rem;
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
      border-radius: 0.8rem;
    }
  }
</style>

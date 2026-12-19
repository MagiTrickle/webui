<script lang="ts">
  import { onDestroy } from "svelte";

  import { token } from "../data/auth.svelte";
  import { t } from "../data/locale.svelte";
  import Button from "./ui/Button.svelte";

  import { toast } from "../utils/events";
  import { fetcher } from "../utils/fetcher";
  import { Eye, EyeOff, Info, Password, User } from "./ui/icons";

  let errorTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(errorTimer));
  let login = $state("");
  let password = $state("");
  let showPassword = $state(false);
  let loading = $state(false);
  let error = $state(false);
  let disabled = $derived(!login || !password || loading);

  async function submit() {
    if (disabled) return;
    loading = true;
    error = false;
    try {
      const res = await fetcher.post<{ token?: string; error?: string }>(
        "/auth",
        {
          login,
          password,
        },
        { silent: true },
      );
      if (res.token) {
        token.current = res.token;
      }
    } catch (e) {
      console.error(e);
      toast.error(t("Login failed"));
      error = true;
      clearTimeout(errorTimer);
      errorTimer = setTimeout(() => {
        error = false;
      }, 1000);
    } finally {
      loading = false;
    }
  }
</script>

<form
  onsubmit={(e) => {
    e.preventDefault();
    submit();
  }}
>
  <div class="field">
    <label for="login">{t("Login")}</label>
    <div class="input-wrapper">
      <span class="icon"><User size={18} /></span>
      <input
        id="login"
        name="username"
        type="text"
        autocomplete="username"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="next"
        required
        bind:value={login}
      />
    </div>
  </div>
  <div class="field">
    <label for="password">{t("Password")}</label>
    <div class="input-wrapper">
      <span class="icon"><Password size={18} /></span>
      <input
        id="password"
        name="password"
        type={showPassword ? "text" : "password"}
        class="has-toggle"
        autocomplete="current-password"
        enterkeyhint="done"
        required
        bind:value={password}
      />
      <button
        type="button"
        class="toggle-password"
        aria-label={t("Show password")}
        aria-pressed={showPassword}
        onclick={() => (showPassword = !showPassword)}
      >
        {#if showPassword}
          <EyeOff size={18} />
        {:else}
          <Eye size={18} />
        {/if}
      </button>
    </div>
  </div>
  <div class="actions">
    <div class="helper-text visible">
      <Info size={16} /><span> {t("Entware account credentials")}</span>
    </div>
    <div class="button-container">
      <Button
        type="submit"
        class={error ? "fail" : ""}
        {disabled}
        inactive={disabled}
        style="width: 100%"
      >
        {loading ? t("Loading...") : t("Sign In")}
      </Button>
    </div>
  </div>
</form>

<style>
  .field {
    margin-bottom: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  label {
    color: var(--login-label, var(--text-2));
    font-size: 0.9rem;
  }

  .input-wrapper {
    position: relative;
    display: flex;
    align-items: center;
  }

  .icon {
    position: absolute;
    left: 0.75rem;
    color: var(--login-label, var(--text-2));
    display: flex;
    align-items: center;
    pointer-events: none;
  }

  input {
    background-color: var(--bg-dark-extra);
    border: 1px solid var(--bg-light-extra);
    color: var(--text);
    padding: 0.75rem;
    padding-left: 2.5rem;
    border-radius: 0.5rem;
    font-size: 1rem;
    font-family: var(--font);
    outline: none;
    transition: border-color 0.2s;
    width: 100%;
    box-sizing: border-box;
  }

  input.has-toggle {
    padding-right: 2.5rem;
  }

  .toggle-password {
    position: absolute;
    right: 0.45rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 2rem;
    min-height: 2rem;
    padding: 0;
    border: 0;
    border-radius: 0.35rem;
    background: transparent;
    color: var(--login-label, var(--text-2));
    cursor: pointer;
  }

  .toggle-password:hover {
    color: var(--text);
  }

  .toggle-password:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  input:focus {
    border-color: var(--accent);
  }

  .actions {
    margin-top: 1.5rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  .helper-text {
    flex: 1;
    color: var(--login-label, var(--text-2));
    font-size: 0.8rem;
    font-style: italic;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    opacity: 0;
    transform: translateY(0.15rem);
    transition:
      opacity 0.45s ease,
      transform 0.45s ease;
  }

  .helper-text.visible {
    opacity: 1;
    transform: translateY(0);
  }

  .button-container {
    width: 33.333%;
  }

  @media (prefers-reduced-motion: reduce) {
    input {
      transition: none;
    }
  }
  @media (max-width: 700px) {
    .actions {
      flex-direction: column;
      align-items: stretch;
      gap: 0.8rem;
    }

    .button-container {
      width: 100%;
    }
  }
</style>

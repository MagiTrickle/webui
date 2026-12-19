# Include instead of the existing Frontend rules. Set WEBUI_TARGET in the caller.
WEBUI_INSTALL = python3 tools/install-webui.py --lock webui.lock --target "$(WEBUI_TARGET)" $(if $(filter 1,$(WEBUI_OFFLINE)),--offline)

.PHONY: download_frontend redownload_frontend build_frontend rebuild_frontend

download_frontend: webui.lock tools/install-webui.py
	$(WEBUI_INSTALL) --download-only

redownload_frontend: webui.lock tools/install-webui.py
	$(WEBUI_INSTALL) --download-only --refresh

build_frontend: webui.lock tools/install-webui.py
	$(WEBUI_INSTALL) --package-version "$(PKG_VERSION_DISPLAY)" $(if $(PKG_VERSION_PRERELEASE),--dev) --out "$(FRONTEND_OUT_DIR)"

rebuild_frontend: build_frontend

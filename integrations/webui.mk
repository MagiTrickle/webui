# Set WEBUI_VERSION, WEBUI_TARGET and FRONTEND_OUT_DIR in the backend Makefile.
WEBUI_FILE := webui-$(WEBUI_TARGET).tar.gz
WEBUI_ARCHIVE ?= .build/webui/$(WEBUI_VERSION)/$(WEBUI_FILE)
WEBUI_URL := https://github.com/MagiTrickle/webui/releases/download/$(WEBUI_VERSION)/$(WEBUI_FILE)

.PHONY: download_frontend redownload_frontend build_frontend rebuild_frontend

download_frontend: $(WEBUI_ARCHIVE)

ifneq ($(WEBUI_OFFLINE),1)
$(WEBUI_ARCHIVE) redownload_frontend:
	@test -n "$(WEBUI_VERSION)" || { echo "Set WEBUI_VERSION to a published release" >&2; exit 1; }
	@mkdir -p "$(dir $(WEBUI_ARCHIVE))"
	@tmp=$$(mktemp "$(WEBUI_ARCHIVE).XXXXXX"); trap 'rm -f "$$tmp"' EXIT; \
	curl -fsSL "$(WEBUI_URL)" -o "$$tmp" && mv "$$tmp" "$(WEBUI_ARCHIVE)"
endif

build_frontend: $(WEBUI_ARCHIVE)
	@mkdir -p "$(FRONTEND_OUT_DIR)"
	@cd "$(FRONTEND_OUT_DIR)" && rm -rf assets favicon.svg favicon.png
	tar -xzf "$<" -C "$(FRONTEND_OUT_DIR)"
	@cd "$(FRONTEND_OUT_DIR)" && sed -e 's|__PACKAGE_VERSION__|$(PKG_VERSION_DISPLAY)|g' \
		-e 's|__PACKAGE_IS_DEV__|$(if $(PKG_VERSION_PRERELEASE),true,false)|g' index.html > index.tmp && mv index.tmp index.html

rebuild_frontend: build_frontend

# A downloaded WebUI bundle can be packaged without installing Bun.
.PHONY: set-version
set-version:
	sed -i -e "s|__PACKAGE_VERSION__|$${PKG_VERSION_DISPLAY:?}|g" \
		-e 's|__PACKAGE_IS_DEV__|$(if $(PKG_VERSION_PRERELEASE),true,false)|g' \
		"$${OUT_DIR:?}/index.html"

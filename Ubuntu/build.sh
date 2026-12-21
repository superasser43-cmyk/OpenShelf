#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir -p "$root"/DEBIAN "$root"/usr/share/openshelf "$root"/usr/bin "$root"/usr/share/applications "$root"/usr/share/pixmaps "$root"/usr/share/doc/openshelf
cat > "$root/DEBIAN/control" <<EOF
Package: openshelf
Version: 1.5.2
Architecture: all
Maintainer: OpenShelf contributors <openshelf@example.invalid>
Section: utils
Priority: optional
Depends: python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 | gir1.2-webkit2-4.0, python3 (>= 3.10), apt, ca-certificates, xdg-utils, zenity, pkexec | policykit-1, libglib2.0-bin
Recommends: gpgv
Suggests: podman
Description: Arabic GitHub release browser and installer for Ubuntu
 Explore projects and manage AppImages or DEB packages.
EOF
cp updater.js sound.js desktop.py motion.css extras.js shelf.py index.html ui.js logo.png "$root/usr/share/openshelf/"
# Bundle the last good explore index (repo root) so first-run/offline
# explore works; the app refreshes it from the repository when it can.
if [ -f ../explore-index.json ]; then cp ../explore-index.json "$root/usr/share/openshelf/"; fi
cp LICENSE "$root/usr/share/doc/openshelf/copyright"
cp logo.png "$root/usr/share/pixmaps/openshelf.png"
printf '%s\n' '#!/bin/sh' 'exec /usr/bin/python3 /usr/share/openshelf/shelf.py "$@"' > "$root/usr/bin/openshelf"
chmod 755 "$root/usr/bin/openshelf" "$root" "$root/DEBIAN"
cat > "$root/usr/share/applications/openshelf.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=OpenShelf
Comment=Explore GitHub releases for Ubuntu
Exec=openshelf
Icon=openshelf
Terminal=false
Categories=Utility;PackageManager;
EOF
dpkg-deb --root-owner-group -Zxz --build "$root" "${1:-openshelf_1.5.2_all.deb}"

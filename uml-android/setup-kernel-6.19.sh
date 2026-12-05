#!/usr/bin/env bash
# Build the UML SMP kernel on Linux 6.19.14 with the 5 Android patches.
# Reproduces the `smp` branch setup (UML SMP is upstream since 6.19).
set -eu
K=${K:-/tmp/linux-6.19.14}
PATCHES=${PATCHES:-$(dirname "$0")/patches/6.12}
CONFIG=${CONFIG:-$(dirname "$0")/uml-kernel-6.19.config}

if [ ! -d "$K" ]; then
  echo "missing kernel tree $K" >&2
  echo "download and extract https://cdn.kernel.org/pub/linux/kernel/v6.x/linux-6.19.14.tar.xz first" >&2
  exit 1
fi
cd "$K"

# The five patches were written for 6.12 and all apply to 6.19.14 with line
# offsets only (no conflicts, none fixed upstream).
for p in "$PATCHES"/*.patch; do
  echo "applying $(basename "$p")"
  patch -p1 -f < "$p"
done

cp "$CONFIG" .config
./scripts/config -e SMP -e X86_CX8 --set-val NR_CPUS 4
yes "" | make ARCH=um olddefconfig >/tmp/um-olddef-619.log 2>&1

grep -E '^CONFIG_(SMP|NR_CPUS|ANDROID_BINDERFS|TMPFS_XATTR|ARCH_MMAP_RND_BITS|IP_NF_IPTABLES)=' .config

make ARCH=um -j"$(nproc)" >/tmp/um-build-619.log 2>&1
echo "KERNEL_BUILD_OK $(ls -lh linux | awk '{print $5}')"

#!/usr/bin/env bash
# Boot the Android rootfs in UML and print the tail of the captured kmsg log.
set -u
IMG=${IMG:-/tmp/android-uml/redroid.img}
KERNEL=${KERNEL:-/tmp/linux-6.12.120/linux}
MNT=/tmp/android-uml/mnt
TIMEOUT=${TIMEOUT:-100}
MEM=${MEM:-3072M}
EXTRA=${EXTRA:-}

mkdir -p "$MNT"
TMPDIR=/tmp/uml-tmp mkdir -p /tmp/uml-tmp
TMPDIR=/tmp/uml-tmp timeout "$TIMEOUT" "$KERNEL" \
  mem=$MEM ubd0="$IMG" root=/dev/ubda rw init=/uml-init.sh \
  con0=fd:0,fd:1 console=tty0 printk.devkmsg=on \
  androidboot.hardware=redroid androidboot.redroid_gpu_mode=guest \
  androidboot.selinux=permissive selinux=0 $EXTRA \
  > /tmp/uml-run.log 2>&1
echo "UML_EXIT=$?"

sudo mount -o loop "$IMG" "$MNT" || exit 1
echo "=== boot marker ==="
sudo cat "$MNT/boot-marker.txt" 2>/dev/null || echo "(none)"
echo "=== kmsg tail ==="
sudo tail -80 "$MNT/kmsg.log" 2>/dev/null | sed 's/^<[0-9]*>//' || echo "(no kmsg.log)"
echo "=== run log tail ==="
tail -5 /tmp/uml-run.log
sudo umount "$MNT"

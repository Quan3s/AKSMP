#!/busybox sh
export PATH=/system/bin:/system/xbin:/vendor/bin:/bin:/sbin
/busybox mkdir -p /proc /sys /dev /mnt /tmp /run
/busybox mount -t proc proc /proc
/busybox mount -t sysfs sysfs /sys
/busybox mount -t tmpfs tmpfs /dev
/busybox mkdir -p /dev/pts /dev/socket /dev/binderfs /dev/__properties__ /dev/fscklogs
/busybox mount -t devpts devpts /dev/pts 2>/dev/null || true
/busybox mount -t tmpfs tmpfs /run 2>/dev/null || true
/busybox mount -t tmpfs tmpfs /tmp 2>/dev/null || true
/busybox chmod 771 /dev/__properties__ 2>/dev/null || true
/busybox mkdir -p /dev/fscklogs /mnt/vendor /metadata /linkerconfig /apex /debug_ramdisk
/busybox date > /boot-marker.txt
echo "=== START ==="
exec /system/bin/init androidboot.hardware=redroid androidboot.redroid_gpu_mode=guest

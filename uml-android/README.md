# Android in User-Mode Linux (x86_64) - RESULT

**Android 14 (redroid 64-only image) boots completely inside a UML kernel
built from mainline Linux 6.12.120 on x86_64: `sys.boot_completed=1`,
`sys.bootstat.first_boot_completed=1`, boot animation finished.**

Environment: GitHub Codespaces container (2 vCPU, ~7.8 GB RAM), Docker
available, no binder on the host kernel - none needed, binder lives in the
UML kernel.

## Recipe

1. `setup-kernel.sh` builds the UML kernel in `/tmp/linux-6.12.120`:
   - `make ARCH=um defconfig` + binder/binderfs, tmpfs xattr/ACL, PSI,
     memcg (+v1), cgroup/BFP, fuse, overlay, tun, full netfilter/iptables.
   - Kernel patches (all applied by the script):
     - `arch/um/Kconfig`: `HAVE_ARCH_MMAP_RND_BITS` and
       `..._COMPAT_BITS` with MIN/MAX/DEFAULT so Android init finds
       `/proc/sys/vm/mmap_rnd_bits` and `mmap_rnd_compat_bits`.
     - `arch/um/kernel/reboot.c`: intercept `machine_restart` so a guest
       reboot does not kill the UML guest.
     - `arch/um/kernel/tlb.c`: skip `flush_tlb_mm` for a dying mm
       (`mm_users == 0`) - fixes a kernel-mode fault panic in `exit_mmap`.
     - `mm/mmap.c` (CONFIG_UML): honour `MAP_32BIT` in the generic mmap
       layout (ART's `low_4gb` allocations depend on it).
     - `arch/um/include/asm/processor-generic.h`:
       `TASK_UNMAPPED_BASE = 0x1000000000` (was `0x40000000`, which put the
       linker/libraries exactly where ART expects its heap and boot image)
       and `arch_get_mmap_base` capped at `0xF8000000`.
2. Rootfs: `redroid/redroid:14.0.0_64only-latest`, exported, packed into an
   ext4 image, `chmod -R a+rX` (docker export loses exec bits for non-root),
   32-bit boringssl self-tests disabled (UML x86_64 has no 32-bit support).
3. `/uml-init.sh` (inside the image) mounts proc/sys/dev, then
   `exec /system/bin/init androidboot.hardware=redroid
   androidboot.redroid_gpu_mode=guest` so Android init is PID 1 (required
   for its cgroup setup).
4. Boot:
   `linux mem=1536M ubd0=<img> root=/dev/ubda rw init=/uml-init.sh
   con0=fd:0,fd:1 console=tty0 printk.devkmsg=on
   androidboot.hardware=redroid androidboot.redroid_gpu_mode=guest`

## Evidence

- After ~96 s boot time: `sys.boot_completed=1`.
- `servicemanager`, `hwservicemanager`, `surfaceflinger`, `zygote64` and
  `system_server` run; boot animation starts and exits normally.
- Log: `init: processing action (sys.boot_completed=1 ...)`.
- Known remaining noise: Bluetooth HAL/services abort; not fatal for boot.

## SMP on Linux 6.19.14 (branch `smp`)

Linux 6.19 finally supports UML SMP upstream (`CONFIG_SMP`, `ncpus=`,
`arch/um/kernel/smp.c`). The five 6.12 patches were exported to
`patches/6.12/` and all applied cleanly on 6.19.14 (only line offsets, no
conflicts), so none of them is obsolete upstream. Build with `CONFIG_SMP=y`,
`NR_CPUS=4`, then:

- `ncpus=1`: Android boots, `sys.boot_completed=1`.
- `ncpus=2 seccomp=on`: Android boots, `sys.boot_completed=1`;
  inside Android `/proc/cpuinfo` has 2 processors, `nproc` is 2 and
  `/sys/devices/system/cpu/online` is `0-1`. No kernel panic, no random
  segfault observed; only the known Bluetooth HAL crashes remain.

Images: `r14-64.img` stays the 6.12/stable image and
`r14-64-619.img` is the 6.19 SMP test copy.

## Notes

The journey needed real UML fixes, not just Android tweaks: bitmap sysctls,
MAP_32BIT, the mmap base, a TLB-flush panic and reboot interception. Andarium
solves the same class of problems by building LineageOS for UML
(`USER_MODE_LINUX`) on arm64; here we made a stock redroid x86_64 userspace
boot on mainline UML x86_64 instead.

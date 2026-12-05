#!/usr/bin/env bash
# Build the UML kernel used for the Android-in-UML experiment.
# Final working result: Android 14 (redroid 64only) boots inside UML on x86_64
# with sys.boot_completed=1.
set -eu
K=${K:-/tmp/linux-6.12.120}
cd "$K"

make ARCH=um defconfig >/tmp/um-defconfig.log 2>&1

./scripts/config \
  -e ANDROID_BINDER_IPC -e ANDROID_BINDERFS \
  -e NAMESPACES -e USER_NS -e PID_NS -e NET_NS -e UTS_NS -e IPC_NS \
  -e CGROUPS -e CGROUP_SCHED -e CGROUP_FREEZER -e CGROUP_PIDS -e CGROUP_CPUACCT -e CGROUP_DEVICE \
  -e MEMCG -e MEMCG_V1 \
  -e DEVTMPFS -e DEVTMPFS_MOUNT -e TUN -e VETH -e BRIDGE -e NETFILTER -e INET -e IPV6 \
  -e SYSVIPC -e POSIX_MQUEUE -e SIGNALFD -e EPOLL -e TIMERFD -e SECCOMP -e PROC_FS -e SYSFS -e TMPFS \
  -e BLK_DEV_LOOP -e EXT4_FS -e SQUASHFS -e OVERLAY_FS \
  -e TMPFS_XATTR -e TMPFS_POSIX_ACL -e MEMFD_CREATE -e PSI \
  -e CGROUP_BPF -e BPF_SYSCALL -e FUSE_FS

# netfilter/iptables needed by netd
./scripts/config \
  -e NETFILTER -e NETFILTER_ADVANCED -e NETFILTER_XTABLES -e NETFILTER_NETLINK \
  -e NF_CONNTRACK -e NF_NAT -e NF_TABLES -e NF_TABLES_INET -e NF_TABLES_IPV4 -e NF_TABLES_IPV6 -e NF_TABLES_NETDEV \
  -e IP_NF_IPTABLES -e IP_NF_FILTER -e IP_NF_MANGLE -e IP_NF_NAT -e IP_NF_TARGET_REJECT -e IP_NF_TARGET_MASQUERADE \
  -e IP6_NF_IPTABLES -e IP6_NF_FILTER -e IP6_NF_MANGLE -e IP6_NF_NAT -e IP6_NF_TARGET_REJECT -e IP6_NF_TARGET_MASQUERADE \
  -e NETFILTER_XT_MATCH_COMMENT -e NETFILTER_XT_MATCH_CONNTRACK -e NETFILTER_XT_MATCH_MULTIPORT \
  -e NETFILTER_XT_MATCH_OWNER -e NETFILTER_XT_MATCH_POLICY -e NETFILTER_XT_MATCH_SOCKET \
  -e NETFILTER_XT_MATCH_STATE -e NETFILTER_XT_MATCH_TCPMSS -e NETFILTER_XT_MATCH_LIMIT \
  -e NETFILTER_XT_MATCH_MARK -e NETFILTER_XT_MATCH_QUOTA2 -e NETFILTER_XT_MATCH_U32 \
  -e NETFILTER_XT_TARGET_MARK -e NETFILTER_XT_TARGET_LOG -e NETFILTER_XT_TARGET_NFLOG \
  -e NETFILTER_XT_TARGET_REJECT -e NETFILTER_XT_TARGET_TCPMSS -e NETFILTER_XT_TARGET_TPROXY \
  -e NETFILTER_XT_TARGET_NOTRACK -e NETFILTER_XT_SET -e IP_SET -e IP_SET_HASH_IP -e IP_SET_HASH_NET

# --- Kconfig: mmap_rnd_bits / mmap_rnd_compat_bits sysctls (Android init requires them) ---
python3 - <<'PY'
p = 'arch/um/Kconfig'
s = open(p).read()
if 'select HAVE_ARCH_MMAP_RND_BITS' not in s:
    s = s.replace(
        '\tselect HAVE_ARCH_KASAN if X86_64\n\tselect HAVE_ARCH_KASAN_VMALLOC if HAVE_ARCH_KASAN',
        '\tselect HAVE_ARCH_KASAN if X86_64\n\tselect HAVE_ARCH_KASAN_VMALLOC if HAVE_ARCH_KASAN\n\tselect HAVE_ARCH_MMAP_RND_BITS if MMU')
if 'select HAVE_ARCH_MMAP_RND_COMPAT_BITS' not in s:
    s = s.replace('\tselect HAVE_ARCH_MMAP_RND_BITS if MMU',
                  '\tselect HAVE_ARCH_MMAP_RND_BITS if MMU\n\tselect HAVE_ARCH_MMAP_RND_COMPAT_BITS if MMU')
if 'config ARCH_MMAP_RND_BITS_MIN' not in s:
    s = s.replace('config MMU\n\tbool\n\tdefault y\n',
        'config MMU\n\tbool\n\tdefault y\n\n'
        'config ARCH_MMAP_RND_BITS_MIN\n\tint\n\tdefault 28\n\n'
        'config ARCH_MMAP_RND_BITS_MAX\n\tint\n\tdefault 32\n\n'
        'config ARCH_MMAP_RND_BITS_DEFAULT\n\tint\n\tdefault 28\n')
if 'config ARCH_MMAP_RND_COMPAT_BITS_MIN' not in s:
    s = s.replace('config ARCH_MMAP_RND_BITS_DEFAULT\n\tint\n\tdefault 28\n',
        'config ARCH_MMAP_RND_BITS_DEFAULT\n\tint\n\tdefault 28\n\n'
        'config ARCH_MMAP_RND_COMPAT_BITS_MIN\n\tint\n\tdefault 16\n\n'
        'config ARCH_MMAP_RND_COMPAT_BITS_MAX\n\tint\n\tdefault 32\n\n'
        'config ARCH_MMAP_RND_COMPAT_BITS_DEFAULT\n\tint\n\tdefault 16\n')
open(p, 'w').write(s)
PY

# --- reboot.c: keep a guest reboot from killing the UML guest ---
python3 - <<'PY'
p = 'arch/um/kernel/reboot.c'
s = open(p).read()
old = '''void machine_restart(char * __unused)
{
	uml_cleanup();
	reboot_skas();
}'''
new = '''void machine_restart(char * __unused)
{
	printk(KERN_ERR "UML: machine_restart intercepted cmd=%s\\n", __unused ? __unused : "(null)");
	uml_cleanup();
	for (;;) {
		extern void os_idle_sleep(void);
		os_idle_sleep();
	}
}'''
if old in s:
    open(p, 'w').write(s.replace(old, new))
PY

# --- tlb.c: do not walk a dying mm (kernel-mode fault panic in exit_mmap) ---
python3 - <<'PY'
p = 'arch/um/kernel/tlb.c'
s = open(p).read()
old = '''void flush_tlb_mm(struct mm_struct *mm)
{
	struct vm_area_struct *vma;
	VMA_ITERATOR(vmi, mm, 0);
'''
new = '''void flush_tlb_mm(struct mm_struct *mm)
{
	struct vm_area_struct *vma;
	VMA_ITERATOR(vmi, mm, 0);

	/* The address space is going away (exit_mmap()): the maple tree may
	 * already be inconsistent while it is torn down, and there is no other
	 * user left to observe stale translations. Mirrors flush_tlb_all(). */
	if (atomic_read(&mm->mm_users) == 0)
		return;
'''
if old in s:
    open(p, 'w').write(s.replace(old, new))
PY

# --- mm/mmap.c: honour MAP_32BIT for UML (generic layout ignores it; ART needs it) ---
python3 - <<'PY'
p = 'mm/mmap.c'
s = open(p).read()
if 'UML x86_64 runs on the generic mmap layout' not in s:
    anchor = '\tif (flags & MAP_FIXED)\n\t\treturn addr;\n'
    helper = '''#ifdef CONFIG_UML
	/*
	 * UML x86_64 runs on the generic mmap layout, which ignores MAP_32BIT.
	 * Android's ART asks for low_4gb mappings with MAP_32BIT and relies on
	 * x86_64's "first 31 bits" placement for its 32-bit-safe bookkeeping.
	 */
	if (flags & MAP_32BIT) {
		if (addr) {
			addr = PAGE_ALIGN(addr);
			vma = find_vma_prev(mm, addr, &prev);
			if (0x80000000UL - len >= addr && addr >= mmap_min_addr &&
			    (!vma || addr + len <= vm_start_gap(vma)) &&
			    (!prev || addr >= vm_end_gap(prev)))
				return addr;
		}
		info.flags = 0;
		info.length = len;
		info.low_limit = 0x40000000UL;
		info.high_limit = 0x80000000UL;
		info.start_gap = stack_guard_placement(vm_flags);
		return vm_unmapped_area(&info);
	}
#endif
'''
    parts = s.split(anchor)
    assert len(parts) == 3, len(parts)
    s = parts[0] + anchor + helper + parts[1] + anchor + helper + parts[2]
    open(p, 'w').write(s)
PY

# --- processor-generic.h: address-space layout for Android userspace ---
python3 - <<'PY'
p = 'arch/um/include/asm/processor-generic.h'
s = open(p).read()
if 'TASK_UNMAPPED_BASE\t(0x1000000000UL)' not in s:
    s = s.replace('#define TASK_UNMAPPED_BASE\t(0x40000000)',
                  '#define TASK_UNMAPPED_BASE\t(0x1000000000UL)')
if 'arch_get_mmap_base' not in s:
    s = s.rstrip() + '''

/*
 * Android ART keeps 32-bit-safe bookkeeping and breaks if a mapping lands
 * above 4GB. Cap the top-down mmap search below 4GB.
 */
#define arch_get_mmap_base(addr, base) \\
	min_t(unsigned long, (base), 0xF8000000UL)
'''
open(p, 'w').write(s)
PY

yes "" | make ARCH=um olddefconfig >/tmp/um-olddef.log 2>&1
grep -E 'ANDROID_BINDERFS|TMPFS_XATTR|ARCH_MMAP_RND_BITS=|ARCH_MMAP_RND_COMPAT_BITS=|IP_NF_IPTABLES' .config

make ARCH=um -j"$(nproc)" >/tmp/um-build.log 2>&1
echo "KERNEL_BUILD_OK $(ls -lh linux | awk '{print $5}')"

"""Check local and Docker storage without deleting or modifying any files."""
import argparse
from pathlib import Path
import shutil
import subprocess
import sys


def check(total, free, reserve):
    return free >= reserve + (total + 9) // 10


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reserve-mib", type=int, default=1024)
    args = parser.parse_args()
    if args.reserve_mib < 0:
        parser.error("reserve must be non-negative")
    docker = Path(subprocess.check_output(["docker", "info", "--format", "{{.DockerRootDir}}"],text=True).strip())
    roots = [Path(__file__).resolve().parents[1]]
    try:
        readable = docker.is_absolute() and docker.is_dir()
    except OSError:
        readable = False
    if readable:
        roots.append(docker)
    else:
        print("Диск Docker недоступен для локальной проверки. Проверьте место на узле Docker отдельно.", file=sys.stderr)
    ok = True
    for root in roots:
        total,_,free = shutil.disk_usage(root)
        margin = (free - total/10) / 2**20
        print(f"{root} · свободно {free/2**30:.2f} ГиБ · до заполнения на 90% остаётся {margin:.0f} МиБ")
        if not check(total, free, args.reserve_mib * 2**20):
            ok = False
    if not ok:
        sys.exit("Недостаточно места для обновления с выбранным резервом.")


if __name__=="__main__":
    main()

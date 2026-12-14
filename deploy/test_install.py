import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from preflight import check
from install import configuration, FORM, install, PORT_NAMES, SECRET_NAMES

class InstallerTest(unittest.TestCase):
    def setUp(self):
        self.fields = dict(name="friends-1", **dict(zip(PORT_NAMES, ["32001", "32002", "32003"])))

    def test_storage_margin(self):
        self.assertTrue(check(1000,150,50))
        self.assertFalse(check(1000,149,50))
        self.assertFalse(check(1001,150,50))

    def test_profile(self):
        env=configuration(self.fields)
        self.assertEqual(env["APP_URL"],"http://localhost:32001")
        self.assertEqual(len({env[k] for k in SECRET_NAMES}),len(SECRET_NAMES))
        self.assertIn("docker-compose.antivirus.yml",env["COMPOSE_FILE"])
        self.assertIn('name="nonce" value="value"', FORM.format(nonce="value"))

    def test_invalid(self):
        for key,value in [("name","../data"),("name","line\nline"),(PORT_NAMES[1],"32001"),(PORT_NAMES[0],"0")]:
            with self.assertRaises(ValueError):
                configuration({**self.fields,key:value})

    @patch("install.shutil.disk_usage")
    @patch("install.subprocess.run")
    def test_setup(self,run,disk):
        disk.return_value.free=5*1024**3
        run.return_value.stdout=""
        with TemporaryDirectory() as tmp:
            root=Path(tmp)
            install(self.fields,root)
            env=root/".env"
            self.assertEqual(env.stat().st_mode & 0o777,0o600)
            content=env.read_bytes()
            self.assertIn(b"COMPOSE_PROJECT_NAME=friends-1",content)
            self.assertEqual(run.call_args.args[0][:3],["docker","compose","up"])
            with self.assertRaises(ValueError):
                install(self.fields,root)
            self.assertEqual(env.read_bytes(),content)

    @patch("install.shutil.disk_usage")
    @patch("install.subprocess.run")
    def test_collision(self,run,disk):
        disk.return_value.free=5*1024**3
        run.return_value.stdout="volume"
        with TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):
                install(self.fields,Path(tmp))
            self.assertFalse((Path(tmp)/".env").exists())

if __name__=="__main__":
    unittest.main()

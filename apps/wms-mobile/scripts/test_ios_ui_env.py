import unittest
from ios_ui_env import ui_environment


class UiEnvironmentTests(unittest.TestCase):
    def test_credentials_are_not_forwarded_to_ui_runner(self):
        data={'PATH':'/usr/bin','HOME':'/Users/runner','JAVA_HOME':'/jdk',
              'APP_STORE_CONNECT_PRIVATE_KEY':'sentinel','GITHUB_TOKEN':'sentinel',
              'WMS_TOKEN':'sentinel','CM_ENV':'/private/signing/env','API_KEY':'sentinel'}
        result=ui_environment(data)
        self.assertEqual(set(result),{'PATH','HOME','JAVA_HOME','MAESTRO_CLI_NO_ANALYTICS','CI'})
        self.assertNotIn('sentinel',result.values())


if __name__=='__main__':
    unittest.main()

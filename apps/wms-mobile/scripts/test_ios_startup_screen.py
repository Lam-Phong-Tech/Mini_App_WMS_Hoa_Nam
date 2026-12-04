import unittest
from ios_startup_screen import startup_screen


class StartupScreenTests(unittest.TestCase):
    prompt=['HOA NAM SCANNER','Email','“Hoa Nam Scanner” Would Like to Send You Notifications',
            'Notifications may include alerts, sounds, and icon badges. These can be configured in Settings.',
            'Don’t Allow','Allow']

    def test_visible_login(self):
        self.assertEqual(startup_screen(['Email','Mật khẩu','Đăng nhập'],True)['state'],'LOGIN_VISIBLE')

    def test_observed_first_launch_prompt_is_its_own_state(self):
        result=startup_screen(self.prompt,True)
        self.assertEqual(result['state'],'EXPECTED_INITIAL_NOTIFICATION_CONSENT')
        self.assertFalse(result['loginScreenTextChecks']['password'])
        self.assertFalse(result['loginScreenTextChecks']['login'])
        self.assertFalse(result['postConsentInteractionVerified'])

    def test_prompt_still_wins_when_background_login_is_readable(self):
        self.assertEqual(startup_screen(self.prompt+['Mật khẩu','Đăng nhập'],True)['state'],'EXPECTED_INITIAL_NOTIFICATION_CONSENT')

    def test_unsupported_or_unconfigured_push_is_not_accepted(self):
        for configured in (False,None,1):
            self.assertEqual(startup_screen(self.prompt,configured)['state'],'UNRECOGNIZED')

    def test_other_app_prompt_is_not_accepted(self):
        other=[text.replace('Hoa Nam Scanner','Other App').replace('HOA NAM SCANNER','OTHER APP') for text in self.prompt]
        self.assertEqual(startup_screen(other,True)['state'],'UNRECOGNIZED')

    def test_camera_or_unknown_permission_is_not_accepted(self):
        other=[text.replace('Would Like to Send You Notifications','Would Like to Access the Camera') for text in self.prompt]
        self.assertEqual(startup_screen(other,True)['state'],'UNRECOGNIZED')

    def test_other_permission_cannot_hide_behind_readable_login(self):
        other=[text.replace('Would Like to Send You Notifications','Would Like to Access the Camera') for text in self.prompt]
        self.assertEqual(startup_screen(other+['Mật khẩu','Đăng nhập'],True)['state'],'UNRECOGNIZED')

    def test_missing_allow_action_is_not_accepted(self):
        self.assertEqual(startup_screen(self.prompt[:-1],True)['state'],'UNRECOGNIZED')

    def test_blank_or_alert_only_screen_is_not_accepted(self):
        for texts in ([],['Allow','Don’t Allow'],[text for text in self.prompt if text!='Email']):
            self.assertEqual(startup_screen(texts,True)['state'],'UNRECOGNIZED')


if __name__=='__main__':
    unittest.main()

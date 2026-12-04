import unittest
from pathlib import Path
from ios_firebase_resources import verify_firebase_resource


class FirebaseResourceMembershipTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source=(Path(__file__).resolve().parents[1]/'ios/WmsMobile.xcodeproj/project.pbxproj').read_text()

    def test_current_application_contains_firebase(self):
        self.assertEqual(verify_firebase_resource(self.source)['resourcePhaseId'],'13B07F8E1A680F5B00A75B9A')

    def test_file_present_but_omitted_from_resources_is_rejected(self):
        broken=self.source.replace('\t\t\t\tAA971F27E6C248DF9EE7B203 /* GoogleService-Info.plist in Resources */,\n','')
        with self.assertRaisesRegex(AssertionError,'not included exactly once'):
            verify_firebase_resource(broken)

    def test_duplicate_resource_is_rejected(self):
        entry='\t\t\t\tAA971F27E6C248DF9EE7B203 /* GoogleService-Info.plist in Resources */,\n'
        with self.assertRaisesRegex(AssertionError,'not included exactly once'):
            verify_firebase_resource(self.source.replace(entry,entry+entry))

    def test_other_target_resource_phase_is_rejected(self):
        broken=self.source.replace('13B07F8E1A680F5B00A75B9A /* Resources */,','000000000000000000000000 /* Resources */,')
        with self.assertRaisesRegex(AssertionError,'belonging to WmsMobile'):
            verify_firebase_resource(broken)

    def test_wrong_resource_path_is_rejected(self):
        with self.assertRaisesRegex(AssertionError,'path mismatch'):
            verify_firebase_resource(self.source.replace('path = "WmsMobile/GoogleService-Info.plist";','path = "Other/GoogleService-Info.plist";'))

    def test_wrong_file_reference_is_rejected(self):
        with self.assertRaisesRegex(AssertionError,'path mismatch'):
            verify_firebase_resource(self.source.replace('fileRef = AA971F27E6C248DF9EE7B204;','fileRef = 000000000000000000000000;'))


if __name__=='__main__':
    unittest.main()

"""Do not give the UI runner signing, GitHub, API or warehouse credentials."""
def ui_environment(source):
    allowed={'PATH','HOME','USER','LOGNAME','TMPDIR','JAVA_HOME','DEVELOPER_DIR','SDKROOT','LANG','LC_ALL','TERM','SHELL'}
    return {**{key:value for key,value in source.items() if key in allowed},
            'MAESTRO_CLI_NO_ANALYTICS':'1','CI':'true'}

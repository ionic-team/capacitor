package com.getcapacitor;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Environment;
import android.webkit.ValueCallback;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.appcompat.app.AppCompatActivity;
import java.io.File;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

public class BridgeWebChromeClientImageCaptureTest {

    @Rule
    public final TemporaryFolder tempFolder = new TemporaryFolder();

    private Bridge bridge;
    private AppCompatActivity activity;
    private ActivityResultLauncher<Object> activityLauncher;
    private BridgeWebChromeClient client;
    private Intent captureIntent;
    private Uri imageUri;
    private File picturesDir;
    private MockedStatic<Logger> loggerStatic;

    @Before
    @SuppressWarnings("unchecked")
    public void setUp() throws Exception {
        loggerStatic = mockStatic(Logger.class);
        picturesDir = tempFolder.newFolder("Pictures");
        bridge = mock(Bridge.class);
        activity = mock(AppCompatActivity.class);
        PackageManager packageManager = mock(PackageManager.class);
        activityLauncher = mock(ActivityResultLauncher.class);
        captureIntent = mock(Intent.class);
        imageUri = mock(Uri.class);

        when(bridge.getActivity()).thenReturn(activity);
        when(activity.getPackageManager()).thenReturn(packageManager);
        when(activity.getExternalFilesDir(Environment.DIRECTORY_PICTURES)).thenReturn(picturesDir);
        when(captureIntent.resolveActivity(packageManager)).thenReturn(mock(ComponentName.class));

        client = mock(BridgeWebChromeClient.class, CALLS_REAL_METHODS);
        setField("bridge", bridge);
        setField("activityLauncher", activityLauncher);
        doReturn(captureIntent).when(client).createImageCaptureIntent();
        doReturn(imageUri).when(client).getUriForImageFile(any(Activity.class), any(File.class));
    }

    @After
    public void tearDown() {
        if (loggerStatic != null) {
            loggerStatic.close();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    public void deletesTempFileWhenImageCaptureIsCancelled() throws Exception {
        ValueCallback<Uri[]> callback = mock(ValueCallback.class);

        assertTrue(client.showImageCapturePicker(callback));
        File[] created = picturesDir.listFiles();
        assertTrue(created != null && created.length == 1);

        deliverActivityResult(Activity.RESULT_CANCELED);

        verify(callback).onReceiveValue(null);
        assertFalse(created[0].exists());
    }

    @Test
    @SuppressWarnings("unchecked")
    public void keepsTempFileWhenImageCaptureSucceeds() throws Exception {
        ValueCallback<Uri[]> callback = mock(ValueCallback.class);

        assertTrue(client.showImageCapturePicker(callback));
        File[] created = picturesDir.listFiles();
        assertTrue(created != null && created.length == 1);

        deliverActivityResult(Activity.RESULT_OK);

        ArgumentCaptor<Uri[]> captor = ArgumentCaptor.forClass(Uri[].class);
        verify(callback).onReceiveValue(captor.capture());
        assertArrayEquals(new Uri[] { imageUri }, captor.getValue());
        assertTrue(created[0].exists());
    }

    @Test
    @SuppressWarnings("unchecked")
    public void deletesTempFileWhenFileProviderFails() {
        doThrow(new IllegalArgumentException("unconfigured path")).when(client).getUriForImageFile(any(Activity.class), any(File.class));
        ValueCallback<Uri[]> callback = mock(ValueCallback.class);

        assertFalse(client.showImageCapturePicker(callback));
        File[] remaining = picturesDir.listFiles();
        assertTrue(remaining != null && remaining.length == 0);
    }

    @Test
    @SuppressWarnings("unchecked")
    public void deletesTempFileWhenActivityLaunchFails() {
        doThrow(new ActivityNotFoundException("no camera")).when(activityLauncher).launch(any());
        ValueCallback<Uri[]> callback = mock(ValueCallback.class);

        assertFalse(client.showImageCapturePicker(callback));
        File[] remaining = picturesDir.listFiles();
        assertTrue(remaining != null && remaining.length == 0);
    }

    private void deliverActivityResult(int resultCode) throws Exception {
        Field listenerField = BridgeWebChromeClient.class.getDeclaredField("activityListener");
        listenerField.setAccessible(true);
        Object listener = listenerField.get(client);
        Method onActivityResult = listener.getClass().getDeclaredMethod("onActivityResult", ActivityResult.class);
        onActivityResult.setAccessible(true);
        ActivityResult result = mock(ActivityResult.class);
        when(result.getResultCode()).thenReturn(resultCode);
        onActivityResult.invoke(listener, result);
    }

    private void setField(String name, Object value) throws Exception {
        Field field = BridgeWebChromeClient.class.getDeclaredField(name);
        field.setAccessible(true);
        field.set(client, value);
    }
}

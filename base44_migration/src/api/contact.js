const handleSubmit = async (e) => {
  e.preventDefault();

  try {
    const response = await fetch(
      'https://base44sanmak2.onrender.com/api/contact',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          email,
          subject,
          message,
        }),
      }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || 'Submission failed');
    }

    alert('Your message has been sent successfully!');

    setName('');
    setEmail('');
    setSubject('');
    setMessage('');
  } catch (error) {
    alert(error.message || 'Unable to send your message.');
  }
};
